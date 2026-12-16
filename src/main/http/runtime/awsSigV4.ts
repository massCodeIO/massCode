import type { HttpAwsSigV4Config } from '../../types/http'
import { Buffer } from 'node:buffer'
import { createHash, createHmac } from 'node:crypto'
import { normalizeHttpAwsSigV4Config } from '../../../shared/httpAuth'

export interface SignAwsSigV4Options {
  method: string
  url: string
  headers: Record<string, string>
  body?: Buffer | Uint8Array | string | null
  config?: HttpAwsSigV4Config
  now?: Date
  includeContentSha256?: boolean
}

export function collectAwsSigV4Secrets(
  config?: HttpAwsSigV4Config,
): string[] {
  if (!config)
    return []
  return [config.secretAccessKey, config.sessionToken ?? ''].filter(Boolean)
}

export function encodeRfc3986(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    char => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  )
}

function safeDecodeURIComponent(value: string): string {
  try {
    return decodeURIComponent(value)
  }
  catch {
    return value
  }
}

const S3_SERVICES = new Set([
  's3',
  's3-outposts',
  's3-object-lambda',
  's3express',
])

const UNSIGNABLE_HEADERS = new Set([
  'authorization',
  'cache-control',
  'connection',
  'cookie',
  'expect',
  'from',
  'keep-alive',
  'max-forwards',
  'pragma',
  'range',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'user-agent',
  'via',
  'x-amzn-trace-id',
])

export function buildCanonicalUri(pathname: string, service: string): string {
  if (!pathname)
    return '/'

  const isS3 = S3_SERVICES.has(service.trim().toLowerCase())
  const normalizedPath = isS3 ? pathname : pathname.replace(/\/+/g, '/')
  const segments = normalizedPath
    .split('/')
    .map(segment =>
      encodeRfc3986(isS3 ? safeDecodeURIComponent(segment) : segment),
    )
  const encoded = segments.join('/')
  return encoded.startsWith('/') ? encoded : `/${encoded}`
}

export function buildCanonicalQueryString(url: URL): string {
  const pairs: [string, string][] = []
  for (const [key, value] of url.searchParams.entries()) {
    pairs.push([encodeRfc3986(key), encodeRfc3986(value)])
  }
  pairs.sort((a, b) => {
    if (a[0] < b[0])
      return -1
    if (a[0] > b[0])
      return 1
    if (a[1] < b[1])
      return -1
    if (a[1] > b[1])
      return 1
    return 0
  })
  return pairs.map(([key, value]) => `${key}=${value}`).join('&')
}

function sha256Hex(data: Buffer | Uint8Array | string): string {
  return createHash('sha256').update(data).digest('hex')
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return createHmac('sha256', key).update(data).digest()
}

function toPayloadBuffer(
  body?: Buffer | Uint8Array | string | null,
): Buffer {
  if (Buffer.isBuffer(body))
    return body
  if (body instanceof Uint8Array)
    return Buffer.from(body)
  if (typeof body === 'string')
    return Buffer.from(body, 'utf-8')
  return Buffer.alloc(0)
}

function formatAmzDate(date: Date): string {
  return date.toISOString().replace(/[:-]|\.\d{3}/g, '')
}

export function signAwsSigV4(
  options: SignAwsSigV4Options,
): Record<string, string> {
  const normalized = normalizeHttpAwsSigV4Config(options.config)
  const accessKeyId = normalized.accessKeyId.trim()
  const secretAccessKey = normalized.secretAccessKey
  const region = normalized.region.trim()
  const service = normalized.service.trim()
  const sessionToken = normalized.sessionToken?.trim() ?? ''

  if (!accessKeyId || !secretAccessKey || !region || !service)
    throw new Error('HTTP_AWS_SIGV4_CONFIG_REQUIRED')

  const parsedUrl = new URL(options.url)
  const amzDate = formatAmzDate(options.now ?? new Date())
  const dateStamp = amzDate.slice(0, 8)

  let existingContentSha256: string | undefined
  const result: Record<string, string> = {}

  for (const [key, value] of Object.entries(options.headers)) {
    const lower = key.toLowerCase()
    if (lower === 'authorization' || lower === 'x-amz-date')
      continue
    if (sessionToken && lower === 'x-amz-security-token')
      continue
    if (lower === 'x-amz-content-sha256') {
      const trimmed = value.trim()
      if (trimmed.length > 0) {
        existingContentSha256 = trimmed
        result['X-Amz-Content-Sha256'] = trimmed
      }
      continue
    }
    result[key] = value
  }

  const payloadHash = existingContentSha256 ?? sha256Hex(toPayloadBuffer(options.body))

  result['X-Amz-Date'] = amzDate
  if (options.includeContentSha256 !== false && !existingContentSha256)
    result['X-Amz-Content-Sha256'] = payloadHash
  if (sessionToken)
    result['X-Amz-Security-Token'] = sessionToken

  const headerMap: Record<string, string> = {}
  for (const [key, value] of Object.entries(result)) {
    const lower = key.toLowerCase()
    if (UNSIGNABLE_HEADERS.has(lower))
      continue
    const normalizedValue = value.trim().replace(/\s+/g, ' ')
    headerMap[lower] = lower in headerMap
      ? `${headerMap[lower]},${normalizedValue}`
      : normalizedValue
  }

  if (!('host' in headerMap))
    headerMap.host = parsedUrl.host

  const sortedKeys = Object.keys(headerMap).sort((a, b) =>
    a < b ? -1 : a > b ? 1 : 0,
  )
  const canonicalHeaders = sortedKeys
    .map(key => `${key}:${headerMap[key]}\n`)
    .join('')
  const signedHeaders = sortedKeys.join(';')

  const canonicalUri = buildCanonicalUri(parsedUrl.pathname, service)
  const canonicalQueryString = buildCanonicalQueryString(parsedUrl)
  const canonicalRequest = [
    options.method.toUpperCase(),
    canonicalUri,
    canonicalQueryString,
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n')

  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n')

  const kDate = hmacSha256(`AWS4${secretAccessKey}`, dateStamp)
  const kRegion = hmacSha256(kDate, region)
  const kService = hmacSha256(kRegion, service)
  const kSigning = hmacSha256(kService, 'aws4_request')
  const signature = hmacSha256(kSigning, stringToSign).toString('hex')

  result.Authorization = `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`

  return result
}
