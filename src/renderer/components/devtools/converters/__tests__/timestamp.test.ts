import { describe, expect, it } from 'vitest'
import { parseTimestampInput } from '../timestamp'

describe('timestamp converter', () => {
  it('auto-detects unix seconds and milliseconds', () => {
    const sec = parseTimestampInput('1700000000', 'auto', 1700000060 * 1000)
    expect(sec.ok).toBe(true)
    if (sec.ok) {
      expect(sec.data.detected).toBe('seconds')
      expect(sec.data.unixSeconds).toBe(1700000000)
      expect(sec.data.unixMilliseconds).toBe(1700000000000)
      expect(sec.data.isoUtc).toBe('2023-11-14T22:13:20.000Z')
      expect(sec.data.relative).toBe('1m ago')
    }

    const ms = parseTimestampInput('1700000000500', 'auto', 1700000000500)
    expect(ms.ok).toBe(true)
    if (ms.ok) {
      expect(ms.data.detected).toBe('milliseconds')
      expect(ms.data.unixSeconds).toBe(1700000000)
      expect(ms.data.unixMilliseconds).toBe(1700000000500)
      expect(ms.data.relative).toBe('now')
    }
  })

  it('respects explicit seconds and milliseconds unit overrides', () => {
    const forcedSeconds = parseTimestampInput('1000', 'seconds', 0)
    expect(forcedSeconds.ok && forcedSeconds.data.unixMilliseconds).toBe(1_000_000)

    const forcedMs = parseTimestampInput('1000', 'milliseconds', 0)
    expect(forcedMs.ok && forcedMs.data.unixSeconds).toBe(1)
  })

  it('parses ISO and date strings', () => {
    const result = parseTimestampInput('2026-12-17T07:30:00Z', 'auto', Date.parse('2026-12-17T06:30:00Z'))
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.data.detected).toBe('date')
      expect(result.data.isoUtc).toBe('2026-12-17T07:30:00.000Z')
      expect(result.data.relative).toBe('in 1h')
    }
  })

  it('returns invalidTimestamp for unparseable or empty input', () => {
    expect(parseTimestampInput('')).toEqual({ ok: false, error: 'invalidTimestamp' })
    expect(parseTimestampInput('not-a-date')).toEqual({ ok: false, error: 'invalidTimestamp' })
  })
})
