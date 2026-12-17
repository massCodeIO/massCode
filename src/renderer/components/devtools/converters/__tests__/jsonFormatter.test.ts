import { describe, expect, it } from 'vitest'
import { formatJson } from '../jsonFormatter'

describe('jsonFormatter utilities', () => {
  it('formats and sorts keys recursively while keeping array order', () => {
    const raw = '{"z":1,"a":{"d":4,"b":[3,2,1]}}'
    const result = formatJson(raw, { mode: 'pretty', indent: '2', sortKeys: true })
    expect(result).toEqual({
      ok: true,
      output: '{\n  "a": {\n    "b": [\n      3,\n      2,\n      1\n    ],\n    "d": 4\n  },\n  "z": 1\n}',
    })
  })

  it('supports 4 spaces, tab indent, and minify', () => {
    const raw = '{"a":1,"b":2}'
    expect(formatJson(raw, { mode: 'pretty', indent: 'tab', sortKeys: false })).toEqual({
      ok: true,
      output: '{\n\t"a": 1,\n\t"b": 2\n}',
    })
    expect(formatJson('{\n  "a": 1,\n  "b": 2\n}', { mode: 'minify', indent: '2', sortKeys: false })).toEqual({
      ok: true,
      output: '{"a":1,"b":2}',
    })
  })

  it('escapes and unescapes JSON strings with or without outer quotes', () => {
    const escaped = formatJson('{"hello":"world"}', { mode: 'escape', indent: '2', sortKeys: false })
    expect(escaped).toEqual({
      ok: true,
      output: '"{\\"hello\\":\\"world\\"}"',
    })

    const unescapedQuoted = formatJson('"{\\"b\\":2,\\"a\\":1}"', {
      mode: 'unescape',
      indent: '2',
      sortKeys: true,
    })
    expect(unescapedQuoted).toEqual({
      ok: true,
      output: '{\n  "a": 1,\n  "b": 2\n}',
    })

    const unescapedBare = formatJson('{\\"hello\\":\\"world\\"}', {
      mode: 'unescape',
      indent: '2',
      sortKeys: false,
    })
    expect(unescapedBare).toEqual({
      ok: true,
      output: '{\n  "hello": "world"\n}',
    })

    const unescapedText = formatJson('hello\\nworld', {
      mode: 'unescape',
      indent: '2',
      sortKeys: false,
    })
    expect(unescapedText).toEqual({
      ok: true,
      output: 'hello\nworld',
    })
  })

  it('returns structured errors for invalid JSON or invalid escaped strings', () => {
    expect(formatJson('{bad', { mode: 'pretty', indent: '2', sortKeys: false })).toEqual({
      ok: false,
      error: 'invalidJson',
    })
    expect(formatJson('"unterminated', { mode: 'unescape', indent: '2', sortKeys: false })).toEqual({
      ok: false,
      error: 'invalidEscapedString',
    })
  })
})
