import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  computed,
  createRenderer,
  defineComponent,
  nextTick,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  ssrContextKey,
  useTemplateRef,
} from 'vue'

Object.assign(globalThis, {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  useTemplateRef,
})
const cleanup: Array<() => void> = []

interface IpcResults {
  setVaultPath?: () => unknown
  moveVault?: () => unknown
}

async function setup(results: IpcResults) {
  vi.resetModules()
  const preferences = new Map<string, unknown>([
    ['storage.rootPath', '/storage'],
    ['storage', { vaultPath: '/vault-a' }],
    ['storage.vaultPath', '/vault-a'],
  ])
  const resetVaultHistory = vi.fn()
  const clearHistory = vi.fn()
  const callOrder: string[] = []
  const flushMathWrites = vi.fn(async () => {
    callOrder.push('flush-math')
  })
  const flushSnippetUpdates = vi.fn(async () => {
    callOrder.push('flush-snippets')
  })
  const clearPendingSnippetUpdates = vi.fn(() => {
    callOrder.push('clear-snippets')
  })
  const flushPendingNoteContent = vi.fn(async () => {
    callOrder.push('flush-note-content')
  })
  const clearPendingNoteContent = vi.fn(() => {
    callOrder.push('clear-note-content')
  })
  const flushNoteUpdates = vi.fn(async () => {
    callOrder.push('flush-note-updates')
  })
  const flushPendingDrawingWrites = vi.fn(async () => {
    callOrder.push('flush-drawings')
  })
  const clearPendingNoteUpdates = vi.fn(() => {
    callOrder.push('clear-note-updates')
  })
  const loaded = async () => true
  const getSnippetsCounts = vi.fn(async () => ({ data: { total: 0, trash: 0 } }))

  vi.doMock('@/electron', () => ({
    i18n: { t: (key: string) => key },
    store: { preferences: { get: (key: string) => preferences.get(key) } },
    ipc: {
      invoke: async (channel: string) => {
        if (channel === 'main-menu:open-dialog')
          return '/vault-b'
        if (channel === 'system:get-directory-state')
          return { exists: true, isEmpty: true }
        if (channel === 'system:set-vault-path') {
          callOrder.push('ipc-set-vault')
          return results.setVaultPath!()
        }
        if (channel === 'system:move-vault') {
          callOrder.push('ipc-move-vault')
          return results.moveVault!()
        }
      },
    },
  }))
  vi.doMock('@/composables', () => ({
    resetCodeSpaceInitialization: vi.fn(),
    resetHttpSpaceState: vi.fn(),
    resetNotesSpaceInitialization: vi.fn(),
    useDialog: () => ({ confirm: async () => true }),
    useDrawings: () => ({
      resetDrawings: vi.fn(),
      flushPendingDrawingWrites,
    }),
    useFolders: () => ({ getFolders: loaded }),
    useHttpEnvironments: () => ({ getHttpEnvironments: loaded }),
    useHttpFolders: () => ({ getHttpFolders: loaded }),
    useHttpHistory: () => ({ getHttpHistory: loaded }),
    useHttpRequests: () => ({ getHttpRequests: loaded }),
    useMathNotebook: () => ({
      reset: vi.fn(),
      flushPendingWrites: flushMathWrites,
    }),
    useNavigationHistory: () => ({ clearHistory }),
    useNoteContent: () => ({
      flushPendingNoteContent,
      clearPendingNoteContent,
    }),
    useNoteFolders: () => ({ resetNoteFoldersState: vi.fn() }),
    useNotes: () => ({ clearNotesState: vi.fn(), getNotes: loaded }),
    useNoteTags: () => ({ resetNoteTags: vi.fn() }),
    useNoteUpdate: () => ({
      flushPendingUpdates: flushNoteUpdates,
      clearPendingNoteUpdates,
    }),
    useSnippets: () => ({ getSnippets: loaded }),
    useSnippetUpdate: () => ({
      flushPendingUpdates: flushSnippetUpdates,
      clearPendingSnippetUpdates,
    }),
    useSonner: () => ({ sonner: vi.fn(), dismiss: vi.fn() }),
    useVaultDoctor: () => ({
      report: ref(),
      warningPreview: ref([]),
      conflictCount: ref(0),
      scan: vi.fn(),
      reset: vi.fn(),
    }),
    VAULT_DOCTOR_NOTICE_ID: 'vault-doctor',
  }))
  vi.doMock('@/composables/useCommandPalette', () => ({
    useCommandPalette: () => ({ resetVaultHistory }),
  }))
  vi.doMock('@/composables/ai/nativePreferenceFlows', () => ({
    cancelPreferenceHandoff: vi.fn(),
    claimPreferenceHandoff: vi.fn(),
    finishPreferenceHandoff: vi.fn(),
    preferenceHandoff: ref(),
    registerPreferenceFlow: () => vi.fn(),
    waitForPreferenceUser: vi.fn(),
  }))
  vi.doMock('@/composables/spaces/http/runtimeNavigation', () => ({
    httpRuntimeNavigation: { confirmLeave: async () => true },
  }))
  vi.doMock('vue-router', () => ({
    useRoute: () => ({ query: {} }),
    useRouter: () => ({ replace: vi.fn() }),
  }))
  vi.doMock('~/renderer/services/api', () => ({
    api: {
      snippets: {
        getSnippetsCounts,
      },
    },
  }))

  const { notifyStorageSynced } = await import('@/composables/useStorageMutation')
  const Storage = (await import('../Storage.vue')).default
  const renderer = createRenderer({
    patchProp() {},
    insert() {},
    remove() {},
    createElement: () => ({}),
    createText: () => ({}),
    createComment: () => ({}),
    setText() {},
    setElementText() {},
    parentNode: () => null,
    nextSibling: () => null,
  })
  let bindings!: {
    counts: { total: number, trash: number }
    openVaultStorage: () => Promise<{ status: string }>
    moveVaultStorage: () => Promise<{ status: string }>
    executeVaultMove: (targetPath: string) => Promise<{ status: string }>
  }
  const app = renderer.createApp(
    defineComponent({
      setup() {
        bindings = Storage.setup!({}, { expose() {} } as never) as never
        return () => null
      },
    }),
  )
  app.provide(ssrContextKey, {})
  app.mount({})
  cleanup.push(() => app.unmount())

  return {
    bindings,
    callOrder,
    clearHistory,
    clearPendingNoteContent,
    clearPendingNoteUpdates,
    clearPendingSnippetUpdates,
    flushMathWrites,
    flushNoteUpdates,
    flushPendingDrawingWrites,
    flushPendingNoteContent,
    flushSnippetUpdates,
    getSnippetsCounts,
    notifyStorageSynced,
    preferences,
    resetVaultHistory,
    unmount: () => app.unmount(),
  }
}

afterEach(() => {
  cleanup.splice(0).forEach(dispose => dispose())
})

describe('storage vault switch history', () => {
  it('resets palette and navigation history after opening another vault', async () => {
    const { bindings, clearHistory, resetVaultHistory } = await setup({
      setVaultPath: () => ({ vaultPath: '/vault-b' }),
    })

    await bindings.openVaultStorage()

    expect(resetVaultHistory).toHaveBeenCalledOnce()
    expect(clearHistory).toHaveBeenCalledOnce()
  })

  it('keeps history after reopening the current vault', async () => {
    const { bindings, clearHistory, resetVaultHistory } = await setup({
      setVaultPath: () => ({ vaultPath: '/vault-a' }),
    })

    await bindings.openVaultStorage()

    expect(resetVaultHistory).not.toHaveBeenCalled()
    expect(clearHistory).not.toHaveBeenCalled()
  })

  it('keeps history after moving the same vault', async () => {
    const { bindings, clearHistory, resetVaultHistory } = await setup({
      moveVault: () => ({ vaultPath: '/vault-b' }),
    })

    await bindings.moveVaultStorage()

    expect(resetVaultHistory).not.toHaveBeenCalled()
    expect(clearHistory).not.toHaveBeenCalled()
  })

  it('keeps history when a failed switch rolls back to the previous vault', async () => {
    const { bindings, clearHistory, resetVaultHistory } = await setup({
      setVaultPath: () => {
        throw new Error('watcher failed')
      },
    })

    const result = await bindings.openVaultStorage()

    expect(result.status).toBe('failed')
    expect(resetVaultHistory).not.toHaveBeenCalled()
    expect(clearHistory).not.toHaveBeenCalled()
  })

  it('resets history when a failed switch leaves the new vault active', async () => {
    const { bindings, clearHistory, preferences, resetVaultHistory }
      = await setup({
        setVaultPath: () => {
          preferences.set('storage.vaultPath', '/vault-b')
          throw new Error('watcher failed')
        },
      })

    await bindings.openVaultStorage()

    expect(resetVaultHistory).toHaveBeenCalledOnce()
    expect(clearHistory).toHaveBeenCalledOnce()
  })

  it('flushes all renderer queues before switching vaults and clears queues on vault change', async () => {
    const {
      bindings,
      callOrder,
      clearPendingNoteContent,
      clearPendingNoteUpdates,
      clearPendingSnippetUpdates,
      flushMathWrites,
      flushNoteUpdates,
      flushPendingNoteContent,
      flushSnippetUpdates,
    } = await setup({
      setVaultPath: () => ({ vaultPath: '/vault-b' }),
    })

    await bindings.openVaultStorage()

    expect(flushMathWrites).toHaveBeenCalledOnce()
    expect(flushSnippetUpdates).toHaveBeenCalledOnce()
    expect(flushPendingNoteContent).toHaveBeenCalledOnce()
    expect(flushNoteUpdates).toHaveBeenCalledOnce()
    const ipcIndex = callOrder.indexOf('ipc-set-vault')
    expect(callOrder.indexOf('flush-math')).toBeLessThan(ipcIndex)
    expect(callOrder.indexOf('flush-snippets')).toBeLessThan(ipcIndex)
    expect(callOrder.indexOf('flush-note-content')).toBeLessThan(ipcIndex)
    expect(callOrder.indexOf('flush-note-updates')).toBeLessThan(ipcIndex)
    expect(callOrder.indexOf('flush-drawings')).toBeLessThan(ipcIndex)
    expect(clearPendingSnippetUpdates).toHaveBeenCalledOnce()
    expect(clearPendingNoteContent).toHaveBeenCalledOnce()
    expect(clearPendingNoteUpdates).toHaveBeenCalledOnce()
  })

  it('flushes all renderer queues before moving a vault without clearing queues', async () => {
    const {
      bindings,
      callOrder,
      clearPendingNoteContent,
      clearPendingNoteUpdates,
      clearPendingSnippetUpdates,
    } = await setup({
      moveVault: () => ({ vaultPath: '/vault-b' }),
    })

    await bindings.moveVaultStorage()

    const ipcIndex = callOrder.indexOf('ipc-move-vault')
    expect(callOrder.indexOf('flush-math')).toBeLessThan(ipcIndex)
    expect(callOrder.indexOf('flush-snippets')).toBeLessThan(ipcIndex)
    expect(callOrder.indexOf('flush-note-content')).toBeLessThan(ipcIndex)
    expect(callOrder.indexOf('flush-note-updates')).toBeLessThan(ipcIndex)
    expect(callOrder.indexOf('flush-drawings')).toBeLessThan(ipcIndex)
    expect(clearPendingSnippetUpdates).not.toHaveBeenCalled()
    expect(clearPendingNoteContent).not.toHaveBeenCalled()
    expect(clearPendingNoteUpdates).not.toHaveBeenCalled()
  })

  it('supports direct vault move without opening a folder picker dialog', async () => {
    const { bindings, callOrder } = await setup({
      moveVault: () => ({ vaultPath: '/icloud-container/vault-a' }),
    })

    const result = await bindings.executeVaultMove('/icloud-container/vault-a')

    expect(result.status).toBe('done')
    expect(callOrder).toContain('ipc-move-vault')
  })

  it('refreshes snippet counts on code/all storage-synced events and unsubscribes on unmount', async () => {
    const { bindings, getSnippetsCounts, notifyStorageSynced, unmount }
      = await setup({})

    await Promise.resolve()
    expect(getSnippetsCounts).toHaveBeenCalledTimes(1)
    expect(bindings.counts).toEqual({ total: 0, trash: 0 })

    getSnippetsCounts.mockResolvedValueOnce({ data: { total: 42, trash: 3 } })
    notifyStorageSynced(['notes'])
    await Promise.resolve()
    expect(getSnippetsCounts).toHaveBeenCalledTimes(1)

    notifyStorageSynced(['code'])
    await Promise.resolve()
    await Promise.resolve()
    expect(getSnippetsCounts).toHaveBeenCalledTimes(2)
    expect(bindings.counts).toEqual({ total: 42, trash: 3 })

    getSnippetsCounts.mockResolvedValueOnce({ data: { total: 50, trash: 5 } })
    notifyStorageSynced()
    await Promise.resolve()
    await Promise.resolve()
    expect(getSnippetsCounts).toHaveBeenCalledTimes(3)
    expect(bindings.counts).toEqual({ total: 50, trash: 5 })

    unmount()
    notifyStorageSynced(['code'])
    await Promise.resolve()
    expect(getSnippetsCounts).toHaveBeenCalledTimes(3)
  })
})
