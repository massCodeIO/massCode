export const REGEX_FLAGS = ['g', 'i', 'm', 's', 'u'] as const
export type RegexFlag = (typeof REGEX_FLAGS)[number]

export const MAX_REGEX_MATCHES = 1000

export interface RegexPreset {
  id: 'email' | 'url' | 'ipv4' | 'uuid' | 'date' | 'hexColor'
  pattern: string
  flags: RegexFlag[]
  sampleText: string
}

export const REGEX_PRESETS: readonly RegexPreset[] = [
  {
    id: 'email',
    pattern: '[\\w.+-]+@[\\w-]+\\.[\\w.-]+',
    flags: ['g', 'i'],
    sampleText: 'Contact support@masscode.io or ada.lovelace@example.org for access.',
  },
  {
    id: 'url',
    pattern: 'https?:\\/\\/[^\\s/$.?#].[^\\s]*',
    flags: ['g', 'i'],
    sampleText: 'Docs: https://masscode.io/documentation/tools/ and repo http://localhost:5177/test',
  },
  {
    id: 'ipv4',
    pattern: '\\b(?:\\d{1,3}\\.){3}\\d{1,3}\\b',
    flags: ['g'],
    sampleText: 'Listen on 127.0.0.1 and proxy to 192.168.1.42 (fallback 10.0.0.1).',
  },
  {
    id: 'uuid',
    pattern: '[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}',
    flags: ['g', 'i'],
    sampleText: 'Request ID: 550e8400-e29b-41d4-a716-446655440000, Trace: 123e4567-e89b-12d3-a456-426614174000',
  },
  {
    id: 'date',
    pattern: '(?<year>\\d{4})-(?<month>\\d{2})-(?<day>\\d{2})',
    flags: ['g'],
    sampleText: 'Created 2026-12-16, updated 2026-12-20, archived 2027-01-05.',
  },
  {
    id: 'hexColor',
    pattern: '#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})\\b',
    flags: ['g', 'i'],
    sampleText: 'Palette: #0f172a, #38bdf8, #fff, and #10b981cc.',
  },
]

export interface RegexMatchItem {
  index: number
  value: string
  start: number
  end: number
  groups: Array<string | undefined>
  namedGroups: Record<string, string | undefined>
}

export interface RegexHighlightSegment {
  text: string
  isMatch: boolean
  matchIndex?: number
}

export interface RegexEvaluationResult {
  error: string
  matches: RegexMatchItem[]
  segments: RegexHighlightSegment[]
  truncated: boolean
}

function advanceZeroLengthIndex(text: string, currentIndex: number, unicode: boolean): number {
  if (!unicode)
    return currentIndex + 1

  const codePoint = text.codePointAt(currentIndex)
  return currentIndex + (codePoint !== undefined && codePoint > 0xFFFF ? 2 : 1)
}

function buildSegments(text: string, matches: RegexMatchItem[]): RegexHighlightSegment[] {
  if (!text)
    return []

  const segments: RegexHighlightSegment[] = []
  let cursor = 0

  for (const match of matches) {
    if (match.end <= match.start || match.start < cursor)
      continue

    if (match.start > cursor) {
      segments.push({
        text: text.slice(cursor, match.start),
        isMatch: false,
      })
    }

    segments.push({
      text: text.slice(match.start, match.end),
      isMatch: true,
      matchIndex: match.index,
    })

    cursor = match.end
  }

  if (cursor < text.length) {
    segments.push({
      text: text.slice(cursor),
      isMatch: false,
    })
  }

  return segments
}

export function evaluateRegex(pattern: string, flags: string, text: string): RegexEvaluationResult {
  if (!pattern) {
    return {
      error: '',
      matches: [],
      segments: text ? [{ text, isMatch: false }] : [],
      truncated: false,
    }
  }

  let regex: RegExp
  try {
    regex = new RegExp(pattern, flags)
  }
  catch (error) {
    return {
      error: error instanceof Error ? error.message : String(error),
      matches: [],
      segments: text ? [{ text, isMatch: false }] : [],
      truncated: false,
    }
  }

  const matches: RegexMatchItem[] = []
  let truncated = false
  const isGlobal = regex.global
  const isUnicode = regex.unicode

  if (isGlobal) {
    while (true) {
      const match = regex.exec(text)
      if (!match)
        break
      if (matches.length >= MAX_REGEX_MATCHES) {
        truncated = true
        break
      }

      const value = match[0]
      const start = match.index
      const end = start + value.length
      matches.push({
        index: matches.length,
        value,
        start,
        end,
        groups: match.slice(1),
        namedGroups: match.groups ? { ...match.groups } : {},
      })

      if (value.length === 0) {
        if (regex.lastIndex >= text.length)
          break
        regex.lastIndex = advanceZeroLengthIndex(text, regex.lastIndex, isUnicode)
      }
    }
  }
  else {
    const match = regex.exec(text)
    if (match) {
      const value = match[0]
      matches.push({
        index: 0,
        value,
        start: match.index,
        end: match.index + value.length,
        groups: match.slice(1),
        namedGroups: match.groups ? { ...match.groups } : {},
      })
    }
  }

  return {
    error: '',
    matches,
    segments: buildSegments(text, matches),
    truncated,
  }
}
