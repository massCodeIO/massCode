export type JsonFormatMode = 'pretty' | 'minify' | 'escape' | 'unescape'
export type JsonIndent = '2' | '4' | 'tab'
export type JsonFormatErrorCode = 'invalidJson' | 'invalidEscapedString'

export interface JsonFormatOptions {
  mode: JsonFormatMode
  indent: JsonIndent
  sortKeys: boolean
}

export type JsonFormatResult
  = | { ok: true, output: string }
    | { ok: false, error: JsonFormatErrorCode }

function resolveIndent(indent: JsonIndent): string | number {
  switch (indent) {
    case '4':
      return 4
    case 'tab':
      return '\t'
    case '2':
    default:
      return 2
  }
}

export function sortJsonKeysDeep(value: unknown): unknown {
  if (Array.isArray(value))
    return value.map(item => sortJsonKeysDeep(item))

  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>
    const sorted: Record<string, unknown> = {}
    for (const key of Object.keys(record).sort((a, b) => a.localeCompare(b)))
      sorted[key] = sortJsonKeysDeep(record[key])
    return sorted
  }

  return value
}

function unescapeJsonString(trimmed: string): string | null {
  try {
    if (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) {
      const parsed: unknown = JSON.parse(trimmed)
      return typeof parsed === 'string' ? parsed : null
    }

    const wrapped = `"${trimmed}"`
    const parsed: unknown = JSON.parse(wrapped)
    return typeof parsed === 'string' ? parsed : null
  }
  catch {
    return null
  }
}

export function formatJson(
  input: string,
  options: JsonFormatOptions,
): JsonFormatResult {
  if (!input.trim() && options.mode !== 'escape')
    return { ok: true, output: '' }

  if (options.mode === 'escape') {
    return {
      ok: true,
      output: input ? JSON.stringify(input) : '',
    }
  }

  const indentValue = resolveIndent(options.indent)

  if (options.mode === 'unescape') {
    const unescaped = unescapeJsonString(input.trim())
    if (unescaped === null)
      return { ok: false, error: 'invalidEscapedString' }

    try {
      const parsed: unknown = JSON.parse(unescaped)
      const target = options.sortKeys ? sortJsonKeysDeep(parsed) : parsed
      return {
        ok: true,
        output: JSON.stringify(target, null, indentValue),
      }
    }
    catch {
      return { ok: true, output: unescaped }
    }
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(input)
  }
  catch {
    return { ok: false, error: 'invalidJson' }
  }

  const target = options.sortKeys ? sortJsonKeysDeep(parsed) : parsed
  return {
    ok: true,
    output: options.mode === 'minify'
      ? JSON.stringify(target)
      : JSON.stringify(target, null, indentValue),
  }
}
