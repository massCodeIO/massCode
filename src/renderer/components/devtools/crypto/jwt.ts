export type JwtStatus = 'valid' | 'expired' | 'notYetValid' | 'noExpiry'

export type JwtErrorCode
  = | 'invalidFormat'
    | 'invalidBase64'
    | 'invalidHeaderJson'
    | 'invalidPayloadJson'

export type JwtTimestampKey = 'iat' | 'nbf' | 'exp'

export interface JwtTimestampClaim {
  key: JwtTimestampKey
  unix: number
  local: string
  utc: string
  deltaSeconds: number
  relative: string
}

export interface DecodedJwt {
  header: Record<string, unknown>
  payload: Record<string, unknown>
  headerJson: string
  payloadJson: string
  signature: string
  algorithm: string | null
  type: string | null
  status: JwtStatus
  timestamps: JwtTimestampClaim[]
}

export type JwtDecodeResult
  = | { ok: true, data: DecodedJwt }
    | { ok: false, error: JwtErrorCode }

// Header: {"alg":"HS256","typ":"JWT"}
// Payload: {"sub":"1234567890","name":"Ada Lovelace","role":"admin","iat":1700000000,"exp":1900000000}
export const SAMPLE_JWT
  = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkFkYSBMb3ZlbGFjZSIsInJvbGUiOiJhZG1pbiIsImlhdCI6MTcwMDAwMDAwMCwiZXhwIjoxOTAwMDAwMDAwfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c'

const BASE64URL_RE = /^[\w-]+$/
const TIMESTAMP_KEYS: readonly JwtTimestampKey[] = ['iat', 'nbf', 'exp']

export function decodeBase64Url(segment: string): string {
  if (!segment || !BASE64URL_RE.test(segment))
    throw new Error('Invalid Base64URL characters')

  const base64 = segment.replace(/-/g, '+').replace(/_/g, '/')
  const remainder = base64.length % 4
  if (remainder === 1)
    throw new Error('Invalid Base64URL length')

  const padded = remainder === 0 ? base64 : base64 + '='.repeat(4 - remainder)
  const binary = atob(padded)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++)
    bytes[i] = binary.charCodeAt(i)

  return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
}

function parseJsonObject(raw: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(raw)
    if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed))
      return parsed as Record<string, unknown>
    return null
  }
  catch {
    return null
  }
}

export function formatRelativeDuration(deltaSeconds: number): string {
  const abs = Math.abs(Math.round(deltaSeconds))
  if (abs < 5)
    return 'now'

  const units: Array<[string, number]> = [
    ['y', 365 * 86400],
    ['d', 86400],
    ['h', 3600],
    ['m', 60],
    ['s', 1],
  ]

  const parts: string[] = []
  let remaining = abs

  for (const [suffix, size] of units) {
    if (remaining >= size) {
      const value = Math.floor(remaining / size)
      remaining %= size
      parts.push(`${value}${suffix}`)
      if (parts.length === 2)
        break
    }
  }

  const label = parts.join(' ')
  return deltaSeconds > 0 ? `in ${label}` : `${label} ago`
}

function formatLocalTimestamp(ms: number): string {
  const date = new Date(ms)
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

export function decodeJwt(rawInput: string, nowMs = Date.now()): JwtDecodeResult {
  const trimmed = rawInput.trim().replace(/^bearer\s+/i, '').trim()
  const segments = trimmed.split('.')

  if (segments.length !== 3 || !segments[0] || !segments[1])
    return { ok: false, error: 'invalidFormat' }

  let headerText: string
  let payloadText: string
  try {
    headerText = decodeBase64Url(segments[0])
    payloadText = decodeBase64Url(segments[1])
  }
  catch {
    return { ok: false, error: 'invalidBase64' }
  }

  const header = parseJsonObject(headerText)
  if (!header)
    return { ok: false, error: 'invalidHeaderJson' }

  const payload = parseJsonObject(payloadText)
  if (!payload)
    return { ok: false, error: 'invalidPayloadJson' }

  const timestamps: JwtTimestampClaim[] = []
  for (const key of TIMESTAMP_KEYS) {
    const rawValue = payload[key]
    if (typeof rawValue !== 'number' || !Number.isFinite(rawValue))
      continue

    const ms = rawValue * 1000
    const deltaSeconds = Math.round((ms - nowMs) / 1000)
    timestamps.push({
      key,
      unix: rawValue,
      local: formatLocalTimestamp(ms),
      utc: new Date(ms).toISOString().replace('T', ' ').replace(/\.\d{3}Z$/, ' UTC'),
      deltaSeconds,
      relative: formatRelativeDuration(deltaSeconds),
    })
  }

  const exp = typeof payload.exp === 'number' && Number.isFinite(payload.exp) ? payload.exp : undefined
  const nbf = typeof payload.nbf === 'number' && Number.isFinite(payload.nbf) ? payload.nbf : undefined

  let status: JwtStatus = 'noExpiry'
  if (exp !== undefined && nowMs >= exp * 1000)
    status = 'expired'
  else if (nbf !== undefined && nowMs < nbf * 1000)
    status = 'notYetValid'
  else if (exp !== undefined)
    status = 'valid'

  return {
    ok: true,
    data: {
      header,
      payload,
      headerJson: JSON.stringify(header, null, 2),
      payloadJson: JSON.stringify(payload, null, 2),
      signature: segments[2] ?? '',
      algorithm: typeof header.alg === 'string' ? header.alg : null,
      type: typeof header.typ === 'string' ? header.typ : null,
      status,
      timestamps,
    },
  }
}
