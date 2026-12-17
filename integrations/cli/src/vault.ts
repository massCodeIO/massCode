import type {
  HttpFolderRecord,
  HttpRequestIndexItem,
  HttpStateFile,
} from '../../../src/main/storage/providers/markdown/http/runtime/types'
import type { HttpExecuteRequest } from '../../../src/main/types/http'
import type { HttpCollectionConfig } from '../../../src/shared/httpCollection'
import type { CliHttpRunOptions, PreparedCliHttpRun, PreparedCliHttpStep } from './types'
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import yaml from 'js-yaml'
import { parseRequestFile } from '../../../src/main/storage/providers/markdown/http/runtime/parse'
import { classifyHttpRuntime } from '../../../src/main/storage/providers/markdown/http/runtime/requestRuntimeClassify'
import { normalizeHttpState } from '../../../src/main/storage/providers/markdown/http/runtime/stateNormalize'
import {
  applyHttpCollection,
  httpFolderChain,
  mergeHttpCollectionRuntime,
  readHttpCollection,
  resolveHttpFolderConfig,
} from '../../../src/shared/httpCollection'
import { emptyHttpRuntime, httpRuntimeSchema } from '../../../src/shared/httpRuntime'
import { hasHttpScripts } from '../../../src/shared/httpScripts'
import { CliConfigError } from './errors'

const MAX_RUN_STEPS = 500

function normalizeCollectionInput(raw: string): string {
  const normalized = raw.replace(/\\/g, '/').trim()
  if (!normalized || normalized.startsWith('/') || /^[a-z]:\//i.test(normalized)) {
    throw new CliConfigError(
      'INVALID_COLLECTION',
      `Invalid collection path: "${raw}"`,
    )
  }

  const withoutDot = normalized.replace(/^(?:\.\/)+/, '').replace(/\/+$/, '')
  const segments = withoutDot.split('/').filter(Boolean)
  if (!segments.length || segments.includes('.') || segments.includes('..')) {
    throw new CliConfigError(
      'INVALID_COLLECTION',
      `Invalid collection path: "${raw}"`,
    )
  }

  return segments.join('/')
}

function isInsideDirectory(rootRealPath: string, targetRealPath: string): boolean {
  const rel = path.relative(rootRealPath, targetRealPath)
  return (
    rel !== ''
    && rel !== '..'
    && !rel.startsWith(`..${path.sep}`)
    && !path.isAbsolute(rel)
  )
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function assertValidRawHttpState(raw: unknown, statePath: string): HttpStateFile {
  if (!isPlainObject(raw)) {
    throw new CliConfigError(
      'HTTP_STATE_INVALID',
      `Invalid HTTP state file structure: "${statePath}"`,
    )
  }

  if (raw.folders !== undefined) {
    if (!Array.isArray(raw.folders)) {
      throw new CliConfigError(
        'HTTP_STATE_INVALID',
        `Invalid folders list in HTTP state file: "${statePath}"`,
      )
    }
    for (const folder of raw.folders) {
      if (
        !isPlainObject(folder)
        || typeof folder.id !== 'number'
        || !Number.isFinite(folder.id)
        || typeof folder.name !== 'string'
        || (folder.parentId !== null
          && (typeof folder.parentId !== 'number' || !Number.isFinite(folder.parentId)))
      ) {
        throw new CliConfigError(
          'HTTP_STATE_INVALID',
          `Invalid folder record in HTTP state file: "${statePath}"`,
        )
      }
    }
  }

  if (raw.requests !== undefined) {
    if (!Array.isArray(raw.requests)) {
      throw new CliConfigError(
        'HTTP_STATE_INVALID',
        `Invalid requests index in HTTP state file: "${statePath}"`,
      )
    }
    for (const req of raw.requests) {
      if (
        !isPlainObject(req)
        || typeof req.id !== 'number'
        || !Number.isFinite(req.id)
        || typeof req.filePath !== 'string'
        || !req.filePath.trim()
      ) {
        throw new CliConfigError(
          'HTTP_STATE_INVALID',
          `Invalid request index entry in HTTP state file: "${statePath}"`,
        )
      }
    }
  }

  if (raw.environments !== undefined) {
    if (!Array.isArray(raw.environments)) {
      throw new CliConfigError(
        'HTTP_STATE_INVALID',
        `Invalid environments list in HTTP state file: "${statePath}"`,
      )
    }
    for (const env of raw.environments) {
      if (!isPlainObject(env) || typeof env.name !== 'string') {
        throw new CliConfigError(
          'HTTP_STATE_INVALID',
          `Invalid environment record in HTTP state file: "${statePath}"`,
        )
      }
    }
  }

  return raw as HttpStateFile
}

const VARIABLE_REFERENCE_RE = /\{\{\s*([\w.-]+)\s*\}\}/g

function collectTemplateVariableReferences(
  request: HttpExecuteRequest,
): Set<string> {
  const referenced = new Set<string>()
  const scan = (value?: string | null) => {
    if (!value) {
      return
    }
    for (const match of value.matchAll(VARIABLE_REFERENCE_RE)) {
      referenced.add(match[1])
    }
  }

  scan(request.url)
  for (const header of request.headers) {
    if (header.enabled !== false) {
      scan(header.value)
    }
  }
  for (const query of request.query) {
    if (query.enabled !== false) {
      scan(query.value)
    }
  }
  scan(request.body)
  for (const entry of request.formData) {
    if (entry.enabled !== false) {
      scan(entry.key)
      if (entry.type === 'text') {
        scan(entry.value)
      }
    }
  }

  scan(request.auth.token)
  scan(request.auth.username)
  scan(request.auth.password)
  scan(request.auth.key)
  scan(request.auth.value)
  if (request.auth.awsSigV4) {
    scan(request.auth.awsSigV4.accessKeyId)
    scan(request.auth.awsSigV4.secretAccessKey)
    scan(request.auth.awsSigV4.region)
    scan(request.auth.awsSigV4.service)
    scan(request.auth.awsSigV4.sessionToken)
  }

  return referenced
}

function buildFolderPathMap(folders: HttpFolderRecord[]): Map<number, string> {
  const folderById = new Map(folders.map(folder => [folder.id, folder]))
  const pathById = new Map<number, string>()

  const resolve = (folder: HttpFolderRecord, visiting = new Set<number>()): string => {
    const cached = pathById.get(folder.id)
    if (cached !== undefined) {
      return cached
    }
    if (visiting.has(folder.id)) {
      throw new CliConfigError(
        'HTTP_COLLECTION_INVALID',
        'HTTP folder hierarchy contains a cycle',
      )
    }
    visiting.add(folder.id)

    if (folder.parentId === null) {
      pathById.set(folder.id, folder.name)
      return folder.name
    }

    const parent = folderById.get(folder.parentId)
    if (!parent) {
      throw new CliConfigError(
        'HTTP_COLLECTION_INVALID',
        `HTTP folder "${folder.name}" references missing parent folder ${folder.parentId}`,
      )
    }

    const fullPath = `${resolve(parent, visiting)}/${folder.name}`
    pathById.set(folder.id, fullPath)
    return fullPath
  }

  for (const folder of folders) {
    resolve(folder)
  }

  return pathById
}

function safeReadRequestFile(
  httpRoot: string,
  httpRootRealPath: string,
  filePath: string,
): string {
  const posixPath = path.posix.normalize(filePath.replace(/\\/g, '/'))
  if (
    !posixPath
    || posixPath === '.'
    || posixPath.startsWith('/')
    || /^[a-z]:\//i.test(posixPath)
    || posixPath.split('/').includes('..')
  ) {
    throw new CliConfigError(
      'HTTP_RUN_REQUEST_UNAVAILABLE',
      `Invalid request file path: "${filePath}"`,
    )
  }

  const absolutePath = path.resolve(httpRoot, posixPath)
  if (!isInsideDirectory(httpRootRealPath, path.resolve(httpRootRealPath, posixPath))) {
    throw new CliConfigError(
      'HTTP_RUN_REQUEST_UNAVAILABLE',
      `Request file path escapes http directory: "${filePath}"`,
    )
  }

  let targetRealPath: string
  try {
    targetRealPath = fs.realpathSync(absolutePath)
  }
  catch {
    throw new CliConfigError(
      'HTTP_RUN_REQUEST_UNAVAILABLE',
      `Request file does not exist: "${filePath}"`,
    )
  }

  if (!isInsideDirectory(httpRootRealPath, targetRealPath)) {
    throw new CliConfigError(
      'HTTP_RUN_REQUEST_UNAVAILABLE',
      `Request file resolves outside http directory: "${filePath}"`,
    )
  }

  try {
    return fs.readFileSync(targetRealPath, 'utf8')
  }
  catch {
    throw new CliConfigError(
      'HTTP_RUN_REQUEST_UNAVAILABLE',
      `Failed to read request file: "${filePath}"`,
    )
  }
}

function assertNoUnsupportedBody(request: {
  name: string
  bodyType: string
  formData: { type: string, enabled?: boolean }[]
}) {
  if (request.bodyType === 'binary') {
    throw new CliConfigError(
      'UNSUPPORTED_BODY',
      `Request "${request.name}" uses binary file body, which is not supported in CLI v1`,
    )
  }
  if (
    request.bodyType === 'multipart'
    && request.formData.some(entry => entry.enabled !== false && entry.type === 'file')
  ) {
    throw new CliConfigError(
      'UNSUPPORTED_BODY',
      `Request "${request.name}" uses multipart file upload, which is not supported in CLI v1`,
    )
  }
}

export function prepareCliHttpRun(
  options: CliHttpRunOptions,
  processEnv: NodeJS.ProcessEnv = process.env,
): PreparedCliHttpRun {
  const vaultPath = path.resolve(options.vaultPath)
  try {
    if (!fs.statSync(vaultPath).isDirectory()) {
      throw new CliConfigError(
        'VAULT_NOT_FOUND',
        `Vault path is not a directory: "${options.vaultPath}"`,
      )
    }
  }
  catch (error) {
    if (error instanceof CliConfigError) {
      throw error
    }
    throw new CliConfigError(
      'VAULT_NOT_FOUND',
      `Vault directory does not exist: "${options.vaultPath}"`,
    )
  }

  const httpRoot = path.join(vaultPath, 'http')
  let httpRootRealPath: string
  try {
    if (!fs.statSync(httpRoot).isDirectory()) {
      throw new CliConfigError(
        'HTTP_SPACE_NOT_FOUND',
        `HTTP directory is not a directory: "${httpRoot}"`,
      )
    }
    httpRootRealPath = fs.realpathSync(httpRoot)
  }
  catch (error) {
    if (error instanceof CliConfigError) {
      throw error
    }
    throw new CliConfigError(
      'HTTP_SPACE_NOT_FOUND',
      `HTTP directory does not exist in vault: "${httpRoot}"`,
    )
  }

  const statePath = path.join(httpRoot, '.state.yaml')
  let stateRealPath: string
  try {
    if (!fs.statSync(statePath).isFile()) {
      throw new CliConfigError(
        'HTTP_STATE_NOT_FOUND',
        `HTTP state path is not a file: "${statePath}"`,
      )
    }
    stateRealPath = fs.realpathSync(statePath)
  }
  catch (error) {
    if (error instanceof CliConfigError) {
      throw error
    }
    throw new CliConfigError(
      'HTTP_STATE_NOT_FOUND',
      `HTTP state file does not exist: "${statePath}"`,
    )
  }

  if (!isInsideDirectory(httpRootRealPath, stateRealPath)) {
    throw new CliConfigError(
      'HTTP_STATE_INVALID',
      'HTTP state file resolves outside http directory',
    )
  }

  let rawState: HttpStateFile
  try {
    const stateText = fs.readFileSync(stateRealPath, 'utf8')
    rawState = assertValidRawHttpState(yaml.load(stateText), statePath)
  }
  catch (error) {
    if (error instanceof CliConfigError) {
      throw error
    }
    throw new CliConfigError(
      'HTTP_STATE_INVALID',
      `Failed to parse HTTP state file: "${statePath}"`,
    )
  }

  const state = normalizeHttpState(rawState)
  const collectionCandidate = normalizeCollectionInput(options.collection)
  const folderPathById = buildFolderPathMap(state.folders)

  let resolvedCollection = collectionCandidate
  let matchedFolders = state.folders.filter(
    folder => folderPathById.get(folder.id) === resolvedCollection,
  )
  if (matchedFolders.length === 0 && collectionCandidate.startsWith('http/')) {
    const stripped = collectionCandidate.slice('http/'.length)
    const strippedMatches = state.folders.filter(
      folder => folderPathById.get(folder.id) === stripped,
    )
    if (strippedMatches.length > 0) {
      resolvedCollection = stripped
      matchedFolders = strippedMatches
    }
  }
  if (matchedFolders.length === 0) {
    throw new CliConfigError(
      'COLLECTION_NOT_FOUND',
      `Collection "${resolvedCollection}" was not found in vault`,
    )
  }
  if (matchedFolders.length > 1) {
    throw new CliConfigError(
      'COLLECTION_AMBIGUOUS',
      `Multiple folders match collection path "${resolvedCollection}"`,
    )
  }
  const rootFolder = matchedFolders[0]

  let environmentName: string | null = null
  let environmentVariables: Record<string, string> = {}
  let envSecretKeys: string[] = []
  if (options.envName !== undefined) {
    const matchedEnvs = state.environments.filter(
      env => env.name === options.envName,
    )
    if (matchedEnvs.length === 0) {
      throw new CliConfigError(
        'ENV_NOT_FOUND',
        `Environment "${options.envName}" was not found`,
      )
    }
    if (matchedEnvs.length > 1) {
      throw new CliConfigError(
        'ENV_AMBIGUOUS',
        `Environment name "${options.envName}" is ambiguous (${matchedEnvs.length} matches)`,
      )
    }
    environmentName = matchedEnvs[0].name
    environmentVariables = { ...matchedEnvs[0].variables }
    envSecretKeys = matchedEnvs[0].secretKeys ?? []
  }

  const secretVariables: Record<string, string> = Object.create(null)
  const secretValues: string[] = []
  for (const mapping of options.secrets) {
    const value = processEnv[mapping.envVar]
    if (value === undefined) {
      throw new CliConfigError(
        'SECRET_ENV_MISSING',
        `Environment variable "${mapping.envVar}" for secret "${mapping.name}" is not set`,
      )
    }
    secretVariables[mapping.name] = value
    if (value.length > 0) {
      secretValues.push(value)
    }
  }

  const requestsByFolderPath = new Map<string, HttpRequestIndexItem[]>()
  for (const item of state.requests) {
    const posixFilePath = path.posix.normalize(item.filePath.replace(/\\/g, '/'))
    const dir = path.posix.dirname(posixFilePath)
    const bucket = requestsByFolderPath.get(dir) ?? []
    bucket.push(item)
    requestsByFolderPath.set(dir, bucket)
  }

  const steps: PreparedCliHttpStep[] = []
  const visitedFolders = new Set<number>()

  const visitFolder = (folder: HttpFolderRecord, displayPath: string) => {
    if (visitedFolders.has(folder.id)) {
      throw new CliConfigError(
        'HTTP_RUN_INVALID_FOLDER',
        `Cycle detected in folder "${folder.name}"`,
      )
    }
    visitedFolders.add(folder.id)

    const folderRelPath = folderPathById.get(folder.id)!
    const indexItems = requestsByFolderPath.get(folderRelPath) ?? []

    let collectionConfig: HttpCollectionConfig | undefined
    let folderChain: HttpFolderRecord[]
    try {
      folderChain = httpFolderChain(state.folders, folder.id)
      collectionConfig = resolveHttpFolderConfig(state.folders, folder.id)
    }
    catch (error) {
      const code = error instanceof Error ? error.message : 'HTTP_COLLECTION_INVALID'
      throw new CliConfigError(
        code,
        `Invalid collection configuration for folder "${displayPath}"`,
      )
    }

    if (
      folderChain.some((entry) => {
        const cfg = readHttpCollection(entry)
        return hasHttpScripts(cfg?.runtime.scripts)
      })
    ) {
      throw new CliConfigError(
        'UNSUPPORTED_SCRIPTS',
        `Collection or folder "${displayPath}" contains JavaScript scripts, which are not supported in CLI v1`,
      )
    }

    const folderRequests: {
      id: number
      createdAt: number
      name: string
      step: PreparedCliHttpStep
    }[] = []

    for (const indexItem of indexItems) {
      const source = safeReadRequestFile(httpRoot, httpRootRealPath, indexItem.filePath)
      let parsed
      try {
        parsed = parseRequestFile(source)
      }
      catch {
        throw new CliConfigError(
          'HTTP_RUN_REQUEST_UNAVAILABLE',
          `Failed to parse request file "${indexItem.filePath}"`,
        )
      }

      if (parsed.normalized.isDeleted !== 0) {
        continue
      }
      if (parsed.normalized.protocol === 'websocket') {
        continue
      }

      if (steps.length + folderRequests.length >= MAX_RUN_STEPS) {
        throw new CliConfigError(
          'HTTP_RUN_TOO_LARGE',
          `Collection exceeds maximum run size of ${MAX_RUN_STEPS} requests`,
        )
      }

      const id = typeof parsed.frontmatter.id === 'number'
        ? parsed.frontmatter.id
        : indexItem.id
      const name = typeof parsed.frontmatter.name === 'string' && parsed.frontmatter.name.trim()
        ? parsed.frontmatter.name.trim()
        : path.posix.basename(indexItem.filePath, '.md')
      const createdAt = typeof parsed.frontmatter.createdAt === 'number'
        ? parsed.frontmatter.createdAt
        : (indexItem.meta?.createdAt ?? 0)

      const classified = classifyHttpRuntime(parsed.frontmatter.runtime)
      if (classified.runtimeState !== 'ready') {
        throw new CliConfigError(
          'HTTP_RUN_REQUEST_UNAVAILABLE',
          `Request "${name}" has invalid or unsupported runtime rules`,
        )
      }

      const runtimeParsed = httpRuntimeSchema.safeParse(
        classified.runtime ?? emptyHttpRuntime(),
      )
      if (!runtimeParsed.success) {
        throw new CliConfigError(
          'HTTP_RUN_REQUEST_UNAVAILABLE',
          `Request "${name}" has invalid runtime schema`,
        )
      }

      if (hasHttpScripts(runtimeParsed.data.scripts)) {
        throw new CliConfigError(
          'UNSUPPORTED_SCRIPTS',
          `Request "${name}" contains JavaScript scripts, which are not supported in CLI v1`,
        )
      }

      let mergedRuntime
      try {
        mergedRuntime = mergeHttpCollectionRuntime(
          runtimeParsed.data,
          collectionConfig?.runtime,
        )
      }
      catch (error) {
        const code = error instanceof Error ? error.message : 'HTTP_COLLECTION_RULE_LIMIT'
        throw new CliConfigError(
          code,
          `Request "${name}" exceeds collection rule limit`,
        )
      }

      assertNoUnsupportedBody({
        name,
        bodyType: parsed.normalized.bodyType,
        formData: parsed.normalized.formData,
      })

      const request = {
        method: parsed.normalized.method,
        url: parsed.normalized.url,
        headers: parsed.normalized.headers,
        query: parsed.normalized.query,
        auth: parsed.normalized.auth,
        bodyType: parsed.normalized.bodyType,
        body: parsed.normalized.body,
        formData: parsed.normalized.formData,
      }

      const effective = applyHttpCollection(request, collectionConfig)
      if (effective.auth.type === 'oauth2') {
        throw new CliConfigError(
          'UNSUPPORTED_AUTH',
          `Request "${name}" uses OAuth 2.0 auth, which is not supported in CLI v1`,
        )
      }

      folderRequests.push({
        id,
        createdAt,
        name,
        step: {
          requestId: id,
          name,
          folderPath: displayPath,
          request,
          requestRuntime: runtimeParsed.data,
          runtime: mergedRuntime,
          collectionConfig,
        },
      })
    }

    folderRequests.sort((a, b) => a.createdAt - b.createdAt || a.id - b.id)
    for (const item of folderRequests) {
      steps.push(item.step)
    }

    const childFolders = state.folders
      .filter(child => child.parentId === folder.id)
      .sort(
        (a, b) =>
          a.orderIndex - b.orderIndex
          || a.createdAt - b.createdAt
          || a.id - b.id,
      )

    for (const child of childFolders) {
      visitFolder(child, `${displayPath} / ${child.name}`)
    }
  }

  visitFolder(rootFolder, rootFolder.name)

  if (steps.length === 0) {
    throw new CliConfigError(
      'HTTP_RUN_EMPTY',
      `Collection "${resolvedCollection}" contains no runnable HTTP requests`,
    )
  }

  if (envSecretKeys.length > 0) {
    const envSecretKeySet = new Set(envSecretKeys)
    const providedSecrets = new Set(Object.keys(secretVariables))
    const extractedNames = new Set<string>()
    for (const step of steps) {
      const effective = applyHttpCollection(step.request, step.collectionConfig)
      const referenced = collectTemplateVariableReferences(effective)
      for (const name of referenced) {
        if (
          envSecretKeySet.has(name)
          && !providedSecrets.has(name)
          && !extractedNames.has(name)
        ) {
          throw new CliConfigError(
            'SECRET_MISSING',
            `Secret variable "${name}" required by request "${step.name}" is not provided; pass --secret ${name}=ENV_VAR`,
          )
        }
      }
      for (const rule of step.runtime.extractions) {
        extractedNames.add(rule.name)
      }
    }
  }

  return {
    collection: resolvedCollection,
    folderId: rootFolder.id,
    folderName: rootFolder.name,
    environmentName,
    environmentVariables,
    secretVariables,
    secretValues,
    steps,
  }
}
