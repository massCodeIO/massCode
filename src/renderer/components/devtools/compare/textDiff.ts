import { Chunk } from '@codemirror/merge'
import { Text } from '@codemirror/state'

export interface TextDiffOptions {
  ignoreWhitespace: boolean
  ignoreCase: boolean
}

export interface TextDiffStats {
  addedLines: number
  removedLines: number
  hasChanges: boolean
}

export function normalizeLineForCompare(line: string, options: TextDiffOptions): string {
  let result = line
  if (options.ignoreWhitespace)
    result = result.trim().replace(/[ \t]+/g, ' ')
  if (options.ignoreCase)
    result = result.toLowerCase()
  return result
}

export function normalizeTextForCompare(text: string, options: TextDiffOptions): string {
  if (!options.ignoreWhitespace && !options.ignoreCase)
    return text

  return text
    .split('\n')
    .map(line => normalizeLineForCompare(line, options))
    .join('\n')
}

function countChunkLines(doc: Text, from: number, to: number, end: number): number {
  if (doc.length === 0 || to <= from)
    return 0

  const startLine = doc.lineAt(from).number
  const endLine = doc.lineAt(end).number
  return endLine - startLine + 1
}

export function computeTextDiffStats(
  original: string,
  modified: string,
  options: TextDiffOptions,
): TextDiffStats {
  const a = normalizeTextForCompare(original, options)
  const b = normalizeTextForCompare(modified, options)

  if (a === b) {
    return {
      addedLines: 0,
      removedLines: 0,
      hasChanges: false,
    }
  }

  const docA = Text.of(a.split(/\r\n|\r|\n/))
  const docB = Text.of(b.split(/\r\n|\r|\n/))
  const chunks = Chunk.build(docA, docB, { scanLimit: 2000, timeout: 150 })

  let addedLines = 0
  let removedLines = 0

  for (const chunk of chunks) {
    removedLines += countChunkLines(docA, chunk.fromA, chunk.toA, chunk.endA)
    addedLines += countChunkLines(docB, chunk.fromB, chunk.toB, chunk.endB)
  }

  return {
    addedLines,
    removedLines,
    hasChanges: chunks.length > 0,
  }
}
