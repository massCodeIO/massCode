import type { GlobalPickerUsageEntry } from '../../shared/globalPicker'

const DAY_MS = 24 * 60 * 60 * 1000
const MAX_RECENCY_SCORE = 1200
const MAX_FREQUENCY_SCORE = 1800
const LAST_QUERY_SCORE = 1200
const MAX_USAGE_SCORE = MAX_RECENCY_SCORE + MAX_FREQUENCY_SCORE + LAST_QUERY_SCORE
const MAX_USAGE_TIE_BREAK = 0.3

export function getUsageRankScore(
  entry: GlobalPickerUsageEntry | undefined,
  now = Date.now(),
  rawQuery = '',
): number {
  if (!entry)
    return 0

  const ageDays = Math.max(0, (now - entry.openedAt) / DAY_MS)
  const recencyScore = Math.max(0, MAX_RECENCY_SCORE - ageDays * 120)
  const frequencyScore = Math.min(
    MAX_FREQUENCY_SCORE,
    Math.log2(entry.openCount + 1) * 450,
  )
  const query = rawQuery.trim().toLowerCase()
  const lastQuery = (entry.lastQuery || '').trim().toLowerCase()
  const lastQueryScore = query && lastQuery === query ? LAST_QUERY_SCORE : 0

  return recencyScore + frequencyScore + lastQueryScore
}

/**
 * Переставляет только сильные результаты (первые `strongCount`), подмешивая usage tie-break.
 * Граница `strongCount` и порядок слабых результатов сохраняются.
 */
export function applyUsageTieBreak<T extends { id: number, score?: number }>(
  items: readonly T[],
  strongCount: number,
  usageById: Map<number, GlobalPickerUsageEntry>,
  query: string,
  now = Date.now(),
): T[] {
  const safeStrongCount = Math.max(0, Math.min(strongCount, items.length))
  if (safeStrongCount <= 1 || usageById.size === 0)
    return [...items]

  const strong = items
    .slice(0, safeStrongCount)
    .map((item, index) => {
      const usageScore = getUsageRankScore(usageById.get(item.id), now, query)
      const tieBreak = Math.min(
        MAX_USAGE_TIE_BREAK,
        (Math.max(0, usageScore) / MAX_USAGE_SCORE) * MAX_USAGE_TIE_BREAK,
      )
      return {
        item,
        index,
        score: (item.score ?? 0) + tieBreak,
      }
    })
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map(entry => entry.item)

  return [...strong, ...items.slice(safeStrongCount)]
}
