import { describe, expect, it } from 'vitest'
import {
  CODE_IMAGE_MAX_WIDTH,
  CODE_IMAGE_MIN_WIDTH,
  computeCodeImageWidth,
  getCodeImageMaxWidth,
} from '../sizing'

describe('getCodeImageMaxWidth', () => {
  it('returns the default max width when container width is missing or non-positive', () => {
    expect(getCodeImageMaxWidth()).toBe(CODE_IMAGE_MAX_WIDTH)
    expect(getCodeImageMaxWidth(0)).toBe(CODE_IMAGE_MAX_WIDTH)
    expect(getCodeImageMaxWidth(-100)).toBe(CODE_IMAGE_MAX_WIDTH)
  })

  it('clamps container width between min and max bounds', () => {
    expect(getCodeImageMaxWidth(1400)).toBe(CODE_IMAGE_MAX_WIDTH)
    expect(getCodeImageMaxWidth(760)).toBe(676)
    expect(getCodeImageMaxWidth(400)).toBe(CODE_IMAGE_MIN_WIDTH)
  })
})

describe('computeCodeImageWidth', () => {
  it('uses minimum width for short snippets', () => {
    expect(
      computeCodeImageWidth('const x = 1', {
        fontSize: 14,
        tabSize: 2,
        maxWidth: CODE_IMAGE_MAX_WIDTH,
      }),
    ).toBe(CODE_IMAGE_MIN_WIDTH)
  })

  it('expands width between min and max for medium-length lines', () => {
    const line = 'a'.repeat(80)
    const width = computeCodeImageWidth(line, {
      fontSize: 14,
      tabSize: 2,
      maxWidth: CODE_IMAGE_MAX_WIDTH,
    })

    expect(width).toBeGreaterThan(CODE_IMAGE_MIN_WIDTH)
    expect(width).toBeLessThan(CODE_IMAGE_MAX_WIDTH)
  })

  it('clamps very long lines to maxWidth', () => {
    const line = 'x'.repeat(240)
    expect(
      computeCodeImageWidth(line, {
        fontSize: 14,
        tabSize: 2,
        maxWidth: CODE_IMAGE_MAX_WIDTH,
      }),
    ).toBe(CODE_IMAGE_MAX_WIDTH)

    expect(
      computeCodeImageWidth(line, {
        fontSize: 14,
        tabSize: 2,
        maxWidth: 700,
      }),
    ).toBe(700)
  })

  it('accounts for tabSize when expanding tabs', () => {
    const tabbedLine = `${'\t'.repeat(8)}${'x'.repeat(30)}`
    const smallTab = computeCodeImageWidth(tabbedLine, {
      fontSize: 14,
      tabSize: 2,
      maxWidth: CODE_IMAGE_MAX_WIDTH,
    })
    const largeTab = computeCodeImageWidth(tabbedLine, {
      fontSize: 14,
      tabSize: 8,
      maxWidth: CODE_IMAGE_MAX_WIDTH,
    })

    expect(largeTab).toBeGreaterThan(smallTab)
  })
})
