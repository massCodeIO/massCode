export const CODE_IMAGE_MIN_WIDTH = 520
export const CODE_IMAGE_MAX_WIDTH = 920
export const CODE_IMAGE_CONTAINER_PADDING = 84

/** Compute the maximum allowed frame width for the current viewport container. */
export function getCodeImageMaxWidth(containerWidth?: number): number {
  if (!containerWidth || containerWidth <= 0) {
    return CODE_IMAGE_MAX_WIDTH
  }

  return Math.max(
    CODE_IMAGE_MIN_WIDTH,
    Math.min(CODE_IMAGE_MAX_WIDTH, containerWidth - CODE_IMAGE_CONTAINER_PADDING),
  )
}

/** Estimate an initial frame width that fits the longest code line within bounds. */
export function computeCodeImageWidth(
  value: string,
  options: { fontSize: number, tabSize: number, maxWidth: number },
): number {
  const lines = value.split(/\r\n|\r|\n/)
  const tabSpaces = ' '.repeat(Math.max(1, Math.floor(options.tabSize) || 1))
  const maxLineLength = lines.reduce((max, line) => {
    const expandedLength = line.replace(/\t/g, tabSpaces).length
    return Math.max(max, expandedLength)
  }, 0)

  const charWidth = options.fontSize * 0.62
  const gutterWidth
    = Math.max(3, String(lines.length).length + 1) * charWidth + options.fontSize
  const framePadding = 104
  const desired = Math.ceil(maxLineLength * charWidth + gutterWidth + framePadding)
  const upperBound = Math.max(CODE_IMAGE_MIN_WIDTH, options.maxWidth)

  return Math.max(CODE_IMAGE_MIN_WIDTH, Math.min(desired, upperBound))
}
