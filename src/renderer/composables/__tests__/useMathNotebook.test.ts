import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, reactive, ref, watch } from 'vue'

const invoke = vi.fn()
const markPersistedStorageMutation = vi.fn()
const markUserEdit = vi.fn()

globalThis.ref = ref
globalThis.computed = computed
globalThis.reactive = reactive
globalThis.watch = watch

// Минимальный donations state: useMathNotebook тянет useDonations, который
// читает store.app при импорте модуля.
function createDonationsState() {
  return {
    lastActiveDay: '',
    currentStreak: 0,
    copies: { code: 0, http: 0, notes: 0, math: 0, tools: 0, drawings: 0 },
    created: { code: 0, http: 0, notes: 0, math: 0, drawings: 0 },
    sent: { http: 0 },
    lastShownCopyMilestones: {
      code: 0,
      http: 0,
      notes: 0,
      math: 0,
      tools: 0,
      drawings: 0,
    },
    lastShownCreatedMilestones: {
      code: 0,
      http: 0,
      notes: 0,
      math: 0,
      drawings: 0,
    },
    lastShownSentMilestones: { http: 0 },
  }
}

vi.mock('@/electron', () => ({
  i18n: {
    t: (key: string) => key,
  },
  ipc: {
    invoke,
  },
  store: {
    app: {
      get: () => createDonationsState(),
      set: vi.fn(),
    },
  },
}))

vi.mock('@/composables/useStorageMutation', () => ({
  markPersistedStorageMutation,
  markUserEdit,
}))

describe('useMathNotebook', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.clearAllMocks()
    invoke.mockResolvedValue({
      sheets: [],
      activeSheetId: null,
    })
  })

  it('loads again after reset', async () => {
    const { useMathNotebook } = await import(
      '../math-notebook/useMathNotebook'
    )
    const notebook = useMathNotebook()

    await notebook.init()
    expect(invoke).toHaveBeenCalledTimes(1)

    notebook.reset()
    await notebook.init()

    expect(invoke).toHaveBeenCalledTimes(2)
  })

  it('marks user edit when sheet content changes', async () => {
    const { useMathNotebook } = await import(
      '../math-notebook/useMathNotebook'
    )
    const notebook = useMathNotebook()

    await notebook.init()

    const sheetId = notebook.createSheet()
    expect(sheetId).toBeDefined()
    notebook.updateSheet(sheetId!, '1 + 1')

    expect(markUserEdit).toHaveBeenCalledTimes(1)
    await notebook.flushPendingWrites()
  })

  it('flushes the latest edit before refreshing and bypasses the debounce on exit', async () => {
    const { useMathNotebook } = await import(
      '../math-notebook/useMathNotebook'
    )
    const notebook = useMathNotebook()
    const storedSheet = {
      id: 'local-sheet',
      name: 'Local',
      content: '1 + 1',
      createdAt: 1,
      updatedAt: 1,
    }
    invoke.mockImplementation(async (channel, changes) => {
      if (channel === 'spaces:math:write') {
        for (const change of changes) Object.assign(storedSheet, change.fields)
        return
      }
      return { sheets: [{ ...storedSheet }], activeSheetId: storedSheet.id }
    })

    await notebook.init()
    notebook.updateSheet(storedSheet.id, '2 + 2')
    await notebook.reloadFromDisk()
    expect(notebook.activeSheet.value?.content).toBe('2 + 2')

    notebook.updateSheet(storedSheet.id, '3 + 3')
    expect(storedSheet.content).toBe('2 + 2')
    await notebook.flushPendingWrites()
    expect(storedSheet.content).toBe('3 + 3')
  })

  it('retries pending cloud read and blocks persist until state is loaded', async () => {
    vi.useFakeTimers()

    try {
      // Первый ответ: .state.yaml ещё не докачан из облака.
      invoke.mockResolvedValueOnce({
        sheets: [],
        activeSheetId: null,
        pending: true,
      })

      const { useMathNotebook } = await import(
        '../math-notebook/useMathNotebook'
      )
      const notebook = useMathNotebook()

      await notebook.init()

      // Пока state не докачан, UI показывает состояние синхронизации,
      // создание листов заблокировано, а persist запрещён: запись затёрла
      // бы облачную версию state.
      expect(notebook.isCloudSyncing.value).toBe(true)
      expect(notebook.createSheet()).toBeUndefined()
      expect(notebook.sheets.value).toEqual([])

      notebook.selectSheet('any-sheet')
      expect(invoke).not.toHaveBeenCalledWith(
        'spaces:math:write',
        expect.anything(),
      )

      // После докачки ретрай отдаёт настоящий state.
      const remoteSheet = {
        id: 'remote-sheet',
        name: 'Remote',
        content: '2 + 2',
        createdAt: 1,
        updatedAt: 1,
      }
      invoke.mockResolvedValueOnce({
        sheets: [remoteSheet],
        activeSheetId: 'remote-sheet',
      })
      await vi.advanceTimersByTimeAsync(3000)

      expect(notebook.sheets.value).toEqual([remoteSheet])
      expect(notebook.isCloudSyncing.value).toBe(false)

      // Persist снова разрешён.
      notebook.selectSheet('remote-sheet')
      expect(invoke).toHaveBeenCalledWith('spaces:math:write', [
        { type: 'select', id: 'remote-sheet' },
      ])
    }
    finally {
      vi.useRealTimers()
    }
  })

  it('tracks busy writes and does not re-queue failed writes after reset', async () => {
    vi.useFakeTimers()
    try {
      let rejectWrite!: (error: Error) => void
      invoke.mockImplementation((channel: string) => {
        if (channel === 'spaces:math:write') {
          return new Promise<void>((_resolve, reject) => {
            rejectWrite = reject
          })
        }
        return Promise.resolve({
          sheets: [
            {
              id: 's1',
              name: 'Sheet',
              content: '',
              createdAt: 1,
              updatedAt: 1,
            },
          ],
          activeSheetId: 's1',
        })
      })

      const { useMathNotebook } = await import(
        '../math-notebook/useMathNotebook'
      )
      const notebook = useMathNotebook()
      await notebook.init()

      expect(notebook.hasBusyMathWrites()).toBe(false)
      notebook.updateSheet('s1', 'old-vault-edit')
      expect(notebook.hasBusyMathWrites()).toBe(true)

      const flushPromise = notebook.flushPendingWrites()
      notebook.reset()
      rejectWrite(new Error('old vault failed'))
      await expect(flushPromise).rejects.toThrow('old vault failed')
      expect(notebook.hasBusyMathWrites()).toBe(false)

      invoke.mockResolvedValue({ sheets: [], activeSheetId: null })
      await notebook.init()
      await notebook.flushPendingWrites()
      expect(
        invoke.mock.calls.filter(call => call[0] === 'spaces:math:write'),
      ).toHaveLength(1)
    }
    finally {
      vi.useRealTimers()
    }
  })
})
