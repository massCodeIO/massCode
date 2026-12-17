const NAMED_ENCODE_MAP: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  '\'': '&#39;',
}

const NAMED_DECODE_MAP: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: '\'',
  nbsp: '\u00A0',
  copy: '©',
  reg: '®',
  trade: '™',
  mdash: '—',
  ndash: '–',
  hellip: '…',
  laquo: '«',
  raquo: '»',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  euro: '€',
  pound: '£',
  yen: '¥',
  cent: '¢',
  deg: '°',
  plusmn: '±',
  times: '×',
  divide: '÷',
  rarr: '→',
  larr: '←',
  uarr: '↑',
  darr: '↓',
}

const ENTITY_RE = /&(#x[\da-f]+|#\d+|[a-z][a-z0-9]+);/gi

export function encodeHtmlEntities(
  input: string,
  options: { encodeNonAscii?: boolean } = {},
): string {
  if (!input)
    return ''

  const encodeNonAscii = options.encodeNonAscii === true
  let result = ''

  for (const ch of input) {
    if (ch in NAMED_ENCODE_MAP) {
      result += NAMED_ENCODE_MAP[ch]
      continue
    }

    const codePoint = ch.codePointAt(0)
    if (encodeNonAscii && codePoint !== undefined && codePoint > 127) {
      result += `&#x${codePoint.toString(16).toUpperCase()};`
      continue
    }

    result += ch
  }

  return result
}

export function decodeHtmlEntities(input: string): string {
  if (!input)
    return ''

  return input.replace(ENTITY_RE, (fullMatch, entityBody: string) => {
    if (entityBody.startsWith('#x') || entityBody.startsWith('#X')) {
      const codePoint = Number.parseInt(entityBody.slice(2), 16)
      if (Number.isFinite(codePoint) && codePoint >= 0 && codePoint <= 0x10FFFF)
        return String.fromCodePoint(codePoint)
      return fullMatch
    }

    if (entityBody.startsWith('#')) {
      const codePoint = Number.parseInt(entityBody.slice(1), 10)
      if (Number.isFinite(codePoint) && codePoint >= 0 && codePoint <= 0x10FFFF)
        return String.fromCodePoint(codePoint)
      return fullMatch
    }

    const mapped = NAMED_DECODE_MAP[entityBody] ?? NAMED_DECODE_MAP[entityBody.toLowerCase()]
    return mapped ?? fullMatch
  })
}
