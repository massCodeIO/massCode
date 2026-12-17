import type { IncomingHttpHeaders } from 'node:http'
import type { Dispatcher } from 'undici'
import type {
  HttpAuth,
  HttpBodyType,
  HttpExecuteRequest,
  HttpFormDataEntry,
  HttpHeaderEntry,
  HttpQueryEntry,
  HttpResponseBodyKind,
} from '../../types/http'
import { Buffer } from 'node:buffer'
import { readFileSync } from 'node:fs'
import { basename } from 'node:path'
import {
  applyHttpApiKey,
  normalizeHttpAwsSigV4Config,
  normalizeHttpOAuth2Config,
  normalizeOAuth2TokenVariable,
} from '../../../shared/httpAuth'
import { buildHttpFormBody } from '../../../shared/httpForm'
import { isSseContentType } from '../../../shared/httpSse'
import {
  HTTP_SECRET_MASK,
  interpolateHttpVariables,
} from '../../../shared/httpVariables'

export function interpolate(
  template: string,
  variables: Record<string, string>,
): string {
  return interpolateHttpVariables(template, variables)
}

function interpolateAuth(
  auth: HttpAuth,
  variables: Record<string, string>,
): HttpAuth {
  if (auth.type === 'oauth2') {
    const normalized = normalizeHttpOAuth2Config(auth.oauth2)
    const interpolateField = (value?: string) =>
      value !== undefined ? interpolate(value, variables) : value
    const oauth2 = {
      ...normalized,
      authUrl: interpolateField(normalized.authUrl),
      tokenUrl: interpolateField(normalized.tokenUrl) ?? '',
      clientId: interpolateField(normalized.clientId),
      clientSecret: interpolateField(normalized.clientSecret),
      scope: interpolateField(normalized.scope),
      audience: interpolateField(normalized.audience),
      redirectUri: interpolateField(normalized.redirectUri),
      headerPrefix: interpolateField(normalized.headerPrefix),
      tokenVariable: interpolateField(normalized.tokenVariable),
    }
    const tokenVariable = normalizeOAuth2TokenVariable(oauth2.tokenVariable)
    return {
      ...auth,
      oauth2,
      token: variables[tokenVariable] ?? '',
    }
  }
  if (auth.type === 'awssigv4') {
    const normalized = normalizeHttpAwsSigV4Config(auth.awsSigV4)
    return {
      ...auth,
      awsSigV4: {
        accessKeyId: interpolate(normalized.accessKeyId, variables),
        secretAccessKey: interpolate(normalized.secretAccessKey, variables),
        region: interpolate(normalized.region, variables),
        service: interpolate(normalized.service, variables),
        ...(normalized.sessionToken !== undefined
          ? { sessionToken: interpolate(normalized.sessionToken, variables) }
          : {}),
      },
    }
  }
  return {
    ...auth,
    token:
      auth.token !== undefined
        ? interpolate(auth.token, variables)
        : auth.token,
    username:
      auth.username !== undefined
        ? interpolate(auth.username, variables)
        : auth.username,
    password:
      auth.password !== undefined
        ? interpolate(auth.password, variables)
        : auth.password,
  }
}

export function interpolateRequest(
  request: HttpExecuteRequest,
  variables: Record<string, string>,
): HttpExecuteRequest {
  request = applyHttpApiKey(request, variables)
  return {
    method: request.method,
    url: interpolate(request.url, variables),
    headers: request.headers.map(h => ({
      ...h,
      value: interpolate(h.value, variables),
    })),
    query: request.query.map(q => ({
      ...q,
      value: interpolate(q.value, variables),
    })),
    bodyType: request.bodyType,
    body:
      request.bodyType === 'form-urlencoded'
        ? buildHttpFormBody(request.body, request.formData, variables)
        : request.body !== null
          && request.bodyType !== 'graphql'
          && request.bodyType !== 'binary'
          ? interpolate(request.body, variables)
          : request.body,
    formData: request.formData
      .filter(entry => entry.enabled !== false)
      .map(entry => ({
        ...entry,
        key: interpolate(entry.key, variables),
        type: entry.type,
        value:
          entry.type === 'text'
            ? interpolate(entry.value, variables)
            : entry.value,
      })),
    auth: interpolateAuth(request.auth, variables),
  }
}

export function applyAuth(
  auth: HttpAuth,
  headers: HttpHeaderEntry[],
): HttpHeaderEntry[] {
  if ((auth.type === 'bearer' || auth.type === 'oauth2') && auth.token) {
    const prefix
      = auth.type === 'oauth2'
        ? auth.oauth2?.headerPrefix?.trim() || 'Bearer'
        : 'Bearer'
    return [
      ...headers.filter(
        header => header.key.toLowerCase() !== 'authorization',
      ),
      { key: 'Authorization', value: `${prefix} ${auth.token}` },
    ]
  }

  if (auth.type === 'basic' && auth.username !== undefined) {
    const credentials = Buffer.from(
      `${auth.username}:${auth.password ?? ''}`,
    ).toString('base64')
    return [
      ...headers.filter(
        header => header.key.toLowerCase() !== 'authorization',
      ),
      { key: 'Authorization', value: `Basic ${credentials}` },
    ]
  }

  return headers
}

export function buildUrl(
  rawUrl: string,
  query: HttpQueryEntry[],
  encode = true,
): string {
  if (!encode) {
    const base = rawUrl.split('#')[0]
    const result = query.length
      ? base.split('?')[0]
      + (query.some(entry => entry.enabled !== false && entry.key)
        ? `?${query
          .filter(entry => entry.enabled !== false && entry.key)
          .map(entry => `${entry.key}=${entry.value}`)
          .join('&')}`
        : '')
      : base
    const parsed = new URL(result)
    const rawPath = result.replace(/^https?:\/\/[^/?#]+/i, '') || '/'
    if (
      /[^\x21-\x7E]/.test(result)
      || parsed.pathname + parsed.search
      !== (rawPath.startsWith('?') ? `/${rawPath}` : rawPath)
    ) {
      throw new Error('HTTP_URL_ENCODING_REQUIRED')
    }
    return result
  }
  const url = new URL(rawUrl)
  if (query.length > 0) {
    url.search = ''
  }

  for (const entry of query) {
    if (entry.enabled === false)
      continue
    if (entry.key) {
      url.searchParams.append(entry.key, entry.value)
    }
  }
  return url.toString()
}

export function toHeadersObject(entries: HttpHeaderEntry[]): Record<string, string> {
  const obj: Record<string, string> = {}
  for (const entry of entries) {
    if (entry.enabled === false)
      continue
    if (entry.key) {
      obj[entry.key] = entry.value
    }
  }
  return obj
}

interface BuiltBody {
  body: Dispatcher.DispatchOptions['body'] | FormData
  contentType?: string
}

function readBodyFile(path: string) {
  try {
    return readFileSync(path)
  }
  catch {
    throw new Error('HTTP_BODY_FILE_UNAVAILABLE')
  }
}

export function buildBody(
  bodyType: HttpBodyType,
  body: string | null,
  formData: HttpFormDataEntry[],
): BuiltBody {
  switch (bodyType) {
    case 'binary':
      return {
        body: readBodyFile(body ?? ''),
        contentType: 'application/octet-stream',
      }
    case 'none':
      return { body: undefined }
    case 'graphql':
      return { body: body ?? '', contentType: 'application/json' }
    case 'json':
      return { body: body ?? '', contentType: 'application/json' }
    case 'text':
      return { body: body ?? '', contentType: 'text/plain' }
    case 'form-urlencoded':
      return {
        body: buildHttpFormBody(body, formData),
        contentType: 'application/x-www-form-urlencoded',
      }
    case 'multipart': {
      const fd = new FormData()
      for (const entry of formData) {
        if (!entry.key || entry.enabled === false)
          continue
        if (entry.type === 'file' && entry.value) {
          const buffer = readBodyFile(entry.value)
          const blob = new Blob([buffer])
          fd.append(entry.key, blob, basename(entry.value))
        }
        else {
          fd.append(entry.key, entry.value ?? '')
        }
      }
      return { body: fd }
    }
  }
}

export function detectBodyKind(contentType: string | undefined): HttpResponseBodyKind {
  if (isSseContentType(contentType))
    return 'sse'
  const ct = (contentType ?? '').toLowerCase()
  if (ct.includes('json'))
    return 'json'
  if (
    ct.startsWith('text/')
    || ct.includes('xml')
    || ct.includes('javascript')
    || ct.includes('html')
    || ct.includes('x-www-form-urlencoded')
  ) {
    return 'text'
  }
  return 'binary'
}

export function toHeaderEntries(headers: IncomingHttpHeaders): HttpHeaderEntry[] {
  const entries: HttpHeaderEntry[] = []
  for (const [key, value] of Object.entries(headers)) {
    if (value === undefined)
      continue
    if (Array.isArray(value)) {
      for (const v of value) {
        entries.push({ key, value: v })
      }
    }
    else {
      entries.push({ key, value })
    }
  }
  return entries
}

export function getContentType(headers: IncomingHttpHeaders): string | undefined {
  const value = headers['content-type']
  if (Array.isArray(value))
    return value[0]
  return value
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object'
    ? (value as Record<string, unknown>)
    : null
}

function stringValue(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined
}

function numberValue(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value)
    ? value
    : undefined
}

function getNestedCause(error: unknown): Record<string, unknown> | null {
  return asRecord(asRecord(error)?.cause)
}

function collectErrorCandidates(
  error: unknown,
  seen = new Set<unknown>(),
): unknown[] {
  const record = asRecord(error)
  if (!record || seen.has(error))
    return [error]

  seen.add(error)

  const candidates = [error]
  const cause = record.cause
  if (cause !== undefined) {
    candidates.push(...collectErrorCandidates(cause, seen))
  }

  if (Array.isArray(record.errors)) {
    for (const nested of record.errors) {
      candidates.push(...collectErrorCandidates(nested, seen))
    }
  }

  return candidates
}

function formatHostPort(source: Record<string, unknown>): string | undefined {
  const address = stringValue(source.address)
  const port = numberValue(source.port)
  if (!address)
    return undefined
  return port === undefined ? address : `${address}:${port}`
}

function formatDetailedRequestError(source: unknown): string | undefined {
  const record = asRecord(source)
  if (!record)
    return undefined

  const code = stringValue(record.code)
  const syscall = stringValue(record.syscall)
  const hostPort = formatHostPort(record)

  if (code && hostPort)
    return [syscall, code, hostPort].filter(Boolean).join(' ')

  return undefined
}

function getErrorMessage(error: unknown): string | undefined {
  return stringValue(asRecord(error)?.message)
}

export function formatHttpRequestError(error: unknown): string {
  const candidates = collectErrorCandidates(error)
  const detailedCandidates = candidates
    .map(candidate => ({
      message: formatDetailedRequestError(candidate),
      record: asRecord(candidate),
    }))
    .filter(candidate => candidate.message)

  const ipv4Detailed = detailedCandidates.find((candidate) => {
    return stringValue(candidate.record?.address)?.includes('.') === true
  })

  if (ipv4Detailed?.message)
    return ipv4Detailed.message

  if (detailedCandidates[0]?.message)
    return detailedCandidates[0].message

  const causeMessage = getErrorMessage(getNestedCause(error))
  if (causeMessage && causeMessage !== 'AggregateError')
    return causeMessage

  const nestedMessage = candidates
    .slice(1)
    .map(candidate => getErrorMessage(candidate))
    .find(message => message && message !== 'AggregateError')

  if (nestedMessage)
    return nestedMessage

  if (error instanceof Error && error.message)
    return error.message

  return String(error)
}

export async function readBodyCapped(
  body: NodeJS.ReadableStream,
  cap: number,
): Promise<{ buffer: Buffer, sizeBytes: number, truncated: boolean }> {
  const chunks: Buffer[] = []
  let received = 0
  let truncated = false

  for await (const chunk of body as AsyncIterable<Buffer>) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    if (cap > 0 && received + buf.length > cap) {
      const remaining = cap - received
      if (remaining > 0) {
        chunks.push(buf.subarray(0, remaining))
        received += remaining
      }
      truncated = true
      break
    }
    chunks.push(buf)
    received += buf.length
  }

  if (truncated) {
    const maybeDestroyable = body as unknown as { destroy?: () => void }
    if (typeof maybeDestroyable.destroy === 'function') {
      maybeDestroyable.destroy()
    }
  }

  return {
    buffer: Buffer.concat(chunks),
    sizeBytes: received,
    truncated,
  }
}

/**
 * Убирает значения секретов из текста, который будет записан в vault.
 * Значения сортируются по убыванию длины, чтобы более короткий секрет,
 * являющийся подстрокой более длинного, не ломал замену.
 */
export function maskSecretValues(text: string, secretValues: string[]): string {
  let result = text
  for (const value of [...secretValues]
    .filter(Boolean)
    .sort((a, b) => b.length - a.length)) {
    result = result.split(value).join(HTTP_SECRET_MASK)
    const encoded = encodeURIComponent(value)
    // `URLSearchParams` кодирует пробел как `+`, а не `%20`, поэтому в query
    // значение может выглядеть иначе, чем после `encodeURIComponent`.
    for (const candidate of [encoded, encoded.replace(/%20/g, '+')]) {
      if (candidate !== value) {
        result = result.split(candidate).join(HTTP_SECRET_MASK)
      }
    }
  }
  return result
}
