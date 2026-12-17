import { describe, expect, it } from 'vitest'
import { decodeHtmlEntities, encodeHtmlEntities } from '../htmlEntities'

describe('htmlEntities utilities', () => {
  it('encodes basic HTML special characters', () => {
    expect(encodeHtmlEntities('<div class="a">Tom & \'Jerry\'</div>')).toBe(
      '&lt;div class=&quot;a&quot;&gt;Tom &amp; &#39;Jerry&#39;&lt;/div&gt;',
    )
  })

  it('encodes non-ASCII characters including surrogate pairs when enabled', () => {
    const input = 'Привет 🚀'
    const encoded = encodeHtmlEntities(input, { encodeNonAscii: true })
    expect(encoded).toBe('&#x41F;&#x440;&#x438;&#x432;&#x435;&#x442; &#x1F680;')
    expect(decodeHtmlEntities(encoded)).toBe(input)
  })

  it('decodes named, decimal, and hexadecimal entities', () => {
    expect(decodeHtmlEntities('&lt;p&gt;5 &times; 2 &mdash; &copy; 2026 &#65; &#x1F680;&lt;/p&gt;')).toBe(
      '<p>5 × 2 — © 2026 A 🚀</p>',
    )
  })

  it('preserves unknown entities and out-of-range numeric code points', () => {
    expect(decodeHtmlEntities('&unknown; &#x9999999; &#99999999;')).toBe(
      '&unknown; &#x9999999; &#99999999;',
    )
  })
})
