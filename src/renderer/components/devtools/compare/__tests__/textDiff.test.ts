import { describe, expect, it } from 'vitest'
import { computeTextDiffStats, normalizeTextForCompare } from '../textDiff'

describe('textDiff utilities', () => {
  it('returns no changes for identical texts', () => {
    expect(
      computeTextDiffStats('hello\nworld', 'hello\nworld', {
        ignoreWhitespace: false,
        ignoreCase: false,
      }),
    ).toEqual({
      addedLines: 0,
      removedLines: 0,
      hasChanges: false,
    })
  })

  it('counts added and removed lines accurately', () => {
    const stats = computeTextDiffStats(
      'line 1\nline 2\nline 3\n',
      'line 1\nline 2 updated\nline 3\nline 4\n',
      { ignoreWhitespace: false, ignoreCase: false },
    )
    expect(stats).toEqual({
      addedLines: 2,
      removedLines: 1,
      hasChanges: true,
    })

    const insertOnly = computeTextDiffStats('', 'hello\nworld', {
      ignoreWhitespace: false,
      ignoreCase: false,
    })
    expect(insertOnly).toEqual({
      addedLines: 2,
      removedLines: 0,
      hasChanges: true,
    })
  })

  it('ignores whitespace differences when ignoreWhitespace is enabled', () => {
    const a = '  const x  =   1 \n  return x'
    const b = 'const x = 1\nreturn x'

    expect(
      computeTextDiffStats(a, b, { ignoreWhitespace: false, ignoreCase: false }).hasChanges,
    ).toBe(true)

    expect(
      computeTextDiffStats(a, b, { ignoreWhitespace: true, ignoreCase: false }),
    ).toEqual({
      addedLines: 0,
      removedLines: 0,
      hasChanges: false,
    })
  })

  it('ignores case differences when ignoreCase is enabled', () => {
    expect(
      normalizeTextForCompare('Hello World', { ignoreWhitespace: false, ignoreCase: true }),
    ).toBe('hello world')

    expect(
      computeTextDiffStats('Hello\nWORLD', 'hello\nworld', {
        ignoreWhitespace: false,
        ignoreCase: true,
      }),
    ).toEqual({
      addedLines: 0,
      removedLines: 0,
      hasChanges: false,
    })
  })
})
