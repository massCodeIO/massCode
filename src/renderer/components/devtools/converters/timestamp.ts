import { formatRelativeDuration } from '../crypto/jwt'

export type TimestampUnitMode = 'auto' | 'seconds' | 'milliseconds'
export type DetectedTimestampKind = 'seconds' | 'milliseconds' | 'date'
export type TimestampErrorCode = 'invalidTimestamp'

export interface ParsedTimestamp {
  detected: DetectedTimestampKind
  unixSeconds: number
  unixMilliseconds: number
  isoUtc: string
  local: string
  utc: string
  relative: string
}

export type TimestampParseResult
  = | { ok: true, data: ParsedTimestamp }
    | { ok: false, error: TimestampErrorCode }

const NUMERIC_RE = /^[+-]?\d+(?:\.\d+)?$/
const AUTO_MILLISECONDS_THRESHOLD = 1e11

function formatLocalTimestamp(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

function formatUtcTimestamp(date: Date): string {
  return date.toISOString().replace('T', ' ').replace(/\.\d{3}Z$/, ' UTC')
}

export function parseTimestampInput(
  rawInput: string,
  unitMode: TimestampUnitMode = 'auto',
  nowMs = Date.now(),
): TimestampParseResult {
  const trimmed = rawInput.trim()
  if (!trimmed)
    return { ok: false, error: 'invalidTimestamp' }

  let ms: number
  let detected: DetectedTimestampKind

  if (NUMERIC_RE.test(trimmed)) {
    const num = Number(trimmed)
    if (!Number.isFinite(num))
      return { ok: false, error: 'invalidTimestamp' }

    const isMs
      = unitMode === 'milliseconds'
        || (unitMode === 'auto' && Math.abs(num) >= AUTO_MILLISECONDS_THRESHOLD)

    if (isMs) {
      ms = Math.round(num)
      detected = 'milliseconds'
    }
    else {
      ms = Math.round(num * 1000)
      detected = 'seconds'
    }
  }
  else {
    ms = Date.parse(trimmed)
    if (Number.isNaN(ms))
      return { ok: false, error: 'invalidTimestamp' }
    detected = 'date'
  }

  const date = new Date(ms)
  if (!Number.isFinite(date.getTime()))
    return { ok: false, error: 'invalidTimestamp' }

  const deltaSeconds = Math.round((ms - nowMs) / 1000)

  return {
    ok: true,
    data: {
      detected,
      unixSeconds: Math.floor(ms / 1000),
      unixMilliseconds: ms,
      isoUtc: date.toISOString(),
      local: formatLocalTimestamp(date),
      utc: formatUtcTimestamp(date),
      relative: formatRelativeDuration(deltaSeconds),
    },
  }
}
