import type {
  HttpRuntime,
  HttpRuntimeRead,
} from '../../../../../../shared/httpRuntime'
import type { HttpRequestRecord } from './types'
import { randomUUID } from 'node:crypto'
import path from 'node:path'
import fs from 'fs-extra'
import YAML from 'js-yaml'
import { isHttpRuntime } from '../../../../../../shared/httpRuntime'
import { rememberAppFileChange } from '../../runtime/shared/appChanges'
import { markAppWrittenFileAsLocal } from '../../runtime/shared/cloudFiles'
import { assertEntityFileWritable } from '../../runtime/shared/cloudGuards'
import {
  isCloudFileNotDownloadedError,
  readVaultTextFileSync,
} from '../../runtime/shared/guardedRead'
import { splitFrontmatter } from './parser'
import { classifyHttpRuntime, httpRuntimeRevision } from './requestRuntimeClassify'

export function readRequestRuntime(
  httpRoot: string,
  request: HttpRequestRecord,
): HttpRuntimeRead {
  try {
    const source = readVaultTextFileSync(path.join(httpRoot, request.filePath))
    const { frontmatter } = splitFrontmatter(source)
    return classifyHttpRuntime(frontmatter.runtime)
  }
  catch (error) {
    return {
      runtime: null,
      runtimeState: isCloudFileNotDownloadedError(error)
        ? 'pending'
        : 'invalid',
      runtimeRevision: null,
    }
  }
}

function writeInlineRuntime(
  httpRoot: string,
  request: HttpRequestRecord,
  source: string,
  runtime: HttpRuntime,
): void {
  const target = path.join(httpRoot, request.filePath)
  const { frontmatter, body } = splitFrontmatter(source)
  const next = `---\n${YAML.dump({ ...frontmatter, runtime }, { lineWidth: -1, noRefs: true }).trim()}\n---\n${body}`
  const temporary = path.join(
    path.dirname(target),
    `.${path.basename(target)}.${randomUUID()}.tmp`,
  )
  assertEntityFileWritable(target, request)
  try {
    fs.writeFileSync(temporary, next, { encoding: 'utf8', flag: 'wx' })
    assertEntityFileWritable(target, request)
    if (readVaultTextFileSync(target) !== source)
      throw new Error('RUNTIME_CONFLICT:HTTP request changed on disk')
    fs.renameSync(temporary, target)
    rememberAppFileChange(target)
    markAppWrittenFileAsLocal(target)
  }
  finally {
    if (fs.existsSync(temporary))
      fs.unlinkSync(temporary)
  }
}

export function writeRequestRuntime(
  httpRoot: string,
  request: HttpRequestRecord,
  runtime: HttpRuntime,
  expectedRevision: string,
): string {
  if (!isHttpRuntime(runtime))
    throw new Error('INVALID_RUNTIME:Invalid HTTP runtime rules')
  const target = path.join(httpRoot, request.filePath)
  assertEntityFileWritable(target, request)
  const source = readVaultTextFileSync(target)
  const before = readRequestRuntime(httpRoot, request)
  if (before.runtimeState !== 'ready')
    throw new Error('RUNTIME_UNAVAILABLE:HTTP runtime is unavailable')
  if (before.runtimeRevision !== expectedRevision)
    throw new Error('RUNTIME_CONFLICT:HTTP runtime changed on disk')
  writeInlineRuntime(httpRoot, request, source, runtime)
  return httpRuntimeRevision(runtime)
}
