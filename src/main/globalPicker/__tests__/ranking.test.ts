import type { GlobalPickerUsageEntry } from '../../../shared/globalPicker'
import { describe, expect, it } from 'vitest'
import { applyUsageTieBreak, getUsageRankScore } from '../ranking'

describe('getUsageRankScore', () => {
  it('boosts matching lastQuery and higher openCount', () => {
    const now = 1_700_000_000_000
    const frequent: GlobalPickerUsageEntry = {
      id: 'snippet:1',
      snippetId: 1,
      openedAt: now,
      openCount: 5,
      lastQuery: 'react',
    }
    const rare: GlobalPickerUsageEntry = {
      id: 'snippet:2',
      snippetId: 2,
      openedAt: now - 3 * 24 * 60 * 60 * 1000,
      openCount: 1,
      lastQuery: 'vue',
    }

    expect(getUsageRankScore(frequent, now, 'react')).toBeGreaterThan(
      getUsageRankScore(rare, now, 'react'),
    )
    expect(getUsageRankScore(frequent, now, 'react')).toBeGreaterThan(
      getUsageRankScore(frequent, now, 'other'),
    )
  })
})

describe('applyUsageTieBreak', () => {
  it('promotes frequently used items inside strongCount without crossing weak boundary', () => {
    const now = 1_700_000_000_000
    const usageById = new Map<number, GlobalPickerUsageEntry>([
      [
        2,
        {
          id: 'snippet:2',
          snippetId: 2,
          openedAt: now,
          openCount: 10,
          lastQuery: 'prompt',
        },
      ],
      [
        3,
        {
          id: 'snippet:3',
          snippetId: 3,
          openedAt: now,
          openCount: 50,
          lastQuery: 'prompt',
        },
      ],
    ])

    const items = [
      { id: 1, score: 1.0 },
      { id: 2, score: 0.9 },
      { id: 3, score: 0.4 },
    ]

    const ranked = applyUsageTieBreak(items, 2, usageById, 'prompt', now)
    expect(ranked.map(item => item.id)).toEqual([2, 1, 3])
  })
})
