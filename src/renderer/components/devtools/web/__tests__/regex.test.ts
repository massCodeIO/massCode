import { describe, expect, it } from 'vitest'
import { evaluateRegex, MAX_REGEX_MATCHES } from '../regex'

describe('regex evaluator', () => {
  it('returns empty matches for empty pattern without error', () => {
    const result = evaluateRegex('', 'g', 'hello world')
    expect(result.error).toBe('')
    expect(result.matches).toEqual([])
    expect(result.segments).toEqual([{ text: 'hello world', isMatch: false }])
  })

  it('finds all matches with global flag and builds lossless highlight segments', () => {
    const text = 'foo 12 bar 345 baz'
    const result = evaluateRegex('\\d+', 'g', text)

    expect(result.error).toBe('')
    expect(result.matches).toHaveLength(2)
    expect(result.matches[0]).toMatchObject({ value: '12', start: 4, end: 6 })
    expect(result.matches[1]).toMatchObject({ value: '345', start: 11, end: 14 })
    expect(result.segments.map(s => s.text).join('')).toBe(text)
    expect(result.segments.filter(s => s.isMatch).map(s => s.text)).toEqual(['12', '345'])
  })

  it('respects non-global mode and extracts positional + named capture groups', () => {
    const result = evaluateRegex(
      '(?<year>\\d{4})-(\\d{2})-(\\d{2})',
      '',
      'dates: 2026-12-16 and 2027-01-01',
    )

    expect(result.matches).toHaveLength(1)
    expect(result.matches[0].groups).toEqual(['2026', '12', '16'])
    expect(result.matches[0].namedGroups).toEqual({ year: '2026' })
  })

  it('handles zero-length matches safely without infinite loops', () => {
    const result = evaluateRegex('a*', 'g', 'aba')
    expect(result.error).toBe('')
    expect(result.matches.length).toBeGreaterThan(0)
    expect(result.truncated).toBe(false)

    const unicodeZero = evaluateRegex('^|$', 'gu', '😀')
    expect(unicodeZero.error).toBe('')
    expect(unicodeZero.matches).toHaveLength(2)
  })

  it('caps matches at MAX_REGEX_MATCHES and marks truncated', () => {
    const input = 'a'.repeat(MAX_REGEX_MATCHES + 50)
    const result = evaluateRegex('a', 'g', input)
    expect(result.matches).toHaveLength(MAX_REGEX_MATCHES)
    expect(result.truncated).toBe(true)
  })

  it('returns error string for invalid regex syntax', () => {
    const result = evaluateRegex('[unclosed', 'g', 'test')
    expect(result.error).not.toBe('')
    expect(result.matches).toEqual([])
  })
})
