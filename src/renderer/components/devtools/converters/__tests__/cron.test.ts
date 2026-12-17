import { describe, expect, it } from 'vitest'
import { describeCron, getNextCronRuns, parseCronExpression } from '../cron'

describe('cron expression parser', () => {
  it('parses standard expressions, ranges, steps, aliases, and macros', () => {
    const weekdays = parseCronExpression('0 9 * * MON-FRI')
    expect(weekdays.ok).toBe(true)
    if (weekdays.ok) {
      expect([...weekdays.parsed.dayOfWeek.values].sort()).toEqual([1, 2, 3, 4, 5])
      expect(describeCron(weekdays.parsed).summary).toBe('At 09:00, Monday through Friday')
    }

    const sunday7 = parseCronExpression('0 0 * JAN 7')
    expect(sunday7.ok).toBe(true)
    if (sunday7.ok) {
      expect([...sunday7.parsed.month.values]).toEqual([1])
      expect([...sunday7.parsed.dayOfWeek.values]).toEqual([0])
    }

    const daily = parseCronExpression('@daily')
    expect(daily.ok).toBe(true)
    if (daily.ok)
      expect(daily.parsed.normalized).toBe('0 0 * * *')
  })

  it('rejects malformed expressions with specific error codes', () => {
    expect(parseCronExpression('* * *')).toEqual({
      ok: false,
      error: { code: 'invalidFieldCount' },
    })
    expect(parseCronExpression('60 * * * *')).toEqual({
      ok: false,
      error: { code: 'outOfBounds', field: 'minute' },
    })
    expect(parseCronExpression('* 24 * * *')).toEqual({
      ok: false,
      error: { code: 'outOfBounds', field: 'hour' },
    })
    expect(parseCronExpression('*/0 * * * *')).toEqual({
      ok: false,
      error: { code: 'invalidStep', field: 'minute' },
    })
    expect(parseCronExpression('* * 10-5 * *')).toEqual({
      ok: false,
      error: { code: 'invalidRange', field: 'dayOfMonth' },
    })
  })

  it('computes upcoming UTC runs accurately across month/year boundaries', () => {
    const parsed = parseCronExpression('*/15 * * * *')
    expect(parsed.ok).toBe(true)
    if (!parsed.ok)
      return

    const runs = getNextCronRuns(parsed.parsed, 4, {
      fromDate: new Date('2026-12-31T23:40:20Z'),
      timezone: 'utc',
    })
    expect(runs.map(d => d.toISOString())).toEqual([
      '2026-12-31T23:45:00.000Z',
      '2027-01-01T00:00:00.000Z',
      '2027-01-01T00:15:00.000Z',
      '2027-01-01T00:30:00.000Z',
    ])
  })

  it('applies standard Unix OR semantics when both DOM and DOW are restricted', () => {
    // 1st of month OR every Monday in January 2026 (Jan 1 is Thursday, Jan 5 is Monday)
    const parsed = parseCronExpression('0 9 1 * 1')
    expect(parsed.ok).toBe(true)
    if (!parsed.ok)
      return

    const runs = getNextCronRuns(parsed.parsed, 3, {
      fromDate: new Date('2025-12-31T23:00:00Z'),
      timezone: 'utc',
    })
    expect(runs.map(d => d.toISOString())).toEqual([
      '2026-01-01T09:00:00.000Z',
      '2026-01-05T09:00:00.000Z',
      '2026-01-12T09:00:00.000Z',
    ])
  })

  it('handles leap day and impossible dates without hanging', () => {
    const leap = parseCronExpression('0 0 29 2 *')
    expect(leap.ok).toBe(true)
    if (leap.ok) {
      const runs = getNextCronRuns(leap.parsed, 1, {
        fromDate: new Date('2026-01-01T00:00:00Z'),
        timezone: 'utc',
      })
      expect(runs.map(d => d.toISOString())).toEqual(['2028-02-29T00:00:00.000Z'])
    }

    const impossible = parseCronExpression('0 0 31 2 *')
    expect(impossible.ok).toBe(true)
    if (impossible.ok) {
      const runs = getNextCronRuns(impossible.parsed, 5, {
        fromDate: new Date('2026-01-01T00:00:00Z'),
        timezone: 'utc',
      })
      expect(runs).toEqual([])
    }
  })
})
