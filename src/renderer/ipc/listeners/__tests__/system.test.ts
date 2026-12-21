import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'

async function setup(
  activeSpace: 'code' | 'notes' | 'http' | 'tools' | null,
  routeName = 'main',
) {
  vi.resetModules()
  vi.useFakeTimers()

  const ipcHandlers = new Map<string, (...args: any[]) => void>()
  const state = {
    snippetId: undefined,
  }
  const isCodeSpaceInitialized = ref(true)
  const isNotesSpaceInitialized = ref(true)
  const isHttpSpaceInitialized = ref(true)
  const displayedSnippets = ref<{ id: number }[]>([])
  const getTags = vi.fn(async () => undefined)
  const normalizeCodeSelectionState = vi.fn(async () => undefined)
  const getFolders = vi.fn(async () => undefined)
  const getSnippets = vi.fn(async () => undefined)
  const reloadMathFromDisk = vi.fn(async () => undefined)
  const getNotesGraph = vi.fn(async () => undefined)
  const getNoteFolders = vi.fn(async () => undefined)
  const getNotes = vi.fn(async () => undefined)
  const getNoteTags = vi.fn(async () => undefined)
  const normalizeNotesSelectionState = vi.fn(async () => undefined)
  const refreshHttpSpaceFromDisk = vi.fn(async () => undefined)
  const storageSyncBusy = { value: false }
  const shouldSkipStorageSyncRefresh = vi.fn(() => storageSyncBusy.value)
  const setSemanticIndexingStatus = vi.fn()
  const refreshSemanticIndexingStatus = vi.fn(async () => undefined)
  const flushMathWrites = vi.fn(async () => undefined)
  const hasBusyMathWrites = vi.fn(() => false)
  const flushPendingDrawingWrites = vi.fn(async () => undefined)
  const flushSnippetUpdates = vi.fn(async () => undefined)
  const flushPendingNoteContent = vi.fn(async () => undefined)
  const flushNoteUpdates = vi.fn(async () => undefined)
  const refreshSelectedNote = vi.fn(async () => undefined)
  const hasBusyNoteContentUpdates = vi.fn(() => false)
  const hasBusyNoteUpdates = vi.fn(() => false)
  const refreshSelectedSnippet = vi.fn(async () => undefined)
  const hasBusyContentUpdates = vi.fn(() => false)
  const ipcSend = vi.fn()

  vi.doMock('@/composables', () => ({
    initCodeSpace: vi.fn(async () => undefined),
    useApp: () => ({
      state,
      highlightedFolderIds: ref(new Set<number>()),
      highlightedSnippetIds: ref(new Set<number>()),
      focusedSnippetId: ref<number | undefined>(),
      focusedFolderId: ref<number | undefined>(),
      isAppLoading: ref(false),
      isCodeSpaceInitialized,
      pendingCodeNavigation: ref(false),
    }),
    useFolders: () => ({
      selectFolder: vi.fn(),
      getFolders,
    }),
    useTags: () => ({
      getTags,
    }),
    normalizeCodeSelectionState,
    useNavigationHistory: () => ({
      canGoBack: ref(false),
      canGoForward: ref(false),
      cursor: ref(-1),
      entries: ref([]),
      goBack: vi.fn(),
      goForward: vi.fn(),
      isNavigatingHistory: ref(false),
      recordNavigation: vi.fn(async (navigate: () => Promise<void>) => {
        await navigate()
      }),
    }),
    useMathNotebook: () => ({
      markStale: vi.fn(),
      flushPendingWrites: flushMathWrites,
      hasBusyMathWrites,
      reloadFromDisk: reloadMathFromDisk,
    }),
    useDrawings: () => ({
      reloadFromDisk: vi.fn(async () => undefined),
      flushPendingDrawingWrites,
      hasBusyDrawingUpdates: vi.fn(() => false),
      markDrawingsStale: vi.fn(),
    }),
    useCloudDownloads: () => ({
      refreshCloudDownloadStatus: vi.fn(async () => undefined),
      setCloudDownloadStatus: vi.fn(),
    }),
    useSemanticIndexing: () => ({
      refreshSemanticIndexingStatus,
      setSemanticIndexingStatus,
    }),
    useHttpSpaceInit: () => ({
      refreshHttpSpaceFromDisk,
    }),
    useHttpApp: () => ({
      isHttpSpaceInitialized,
    }),
    useNoteFolders: () => ({
      getNoteFolders,
    }),
    useNoteContent: () => ({
      flushPendingNoteContent,
    }),
    useNotes: () => ({
      getNotes,
      refreshSelectedNote,
      hasBusyNoteContentUpdates,
    }),
    useNotesApp: () => ({
      isNotesSpaceInitialized,
    }),
    useNotesSpaceInitialization: () => ({
      initNotesSpace: vi.fn(async () => undefined),
    }),
    useNotesDashboard: () => ({
      getNotesDashboard: vi.fn(async () => undefined),
    }),
    useNotesGraph: () => ({
      getNotesGraph,
    }),
    normalizeNotesSelectionState,
    useNoteTags: () => ({
      getNoteTags,
    }),
    useNoteUpdate: () => ({
      flushPendingUpdates: flushNoteUpdates,
      hasBusyNoteUpdates,
    }),
    useSnippets: () => ({
      selectSnippet: vi.fn(),
      getSnippets,
      refreshSelectedSnippet,
      selectFirstSnippet: vi.fn(),
      displayedSnippets,
    }),
    useSnippetUpdate: () => ({
      hasBusyContentUpdates,
      flushPendingUpdates: flushSnippetUpdates,
    }),
    useSonner: () => ({
      sonner: vi.fn(),
    }),
    useStorageMutation: () => ({
      shouldSkipStorageSyncRefresh,
    }),
  }))
  vi.doMock('@/electron', () => ({
    i18n: {
      t: vi.fn((key: string) => key),
    },
    ipc: {
      on: vi.fn((channel: string, handler: (...args: any[]) => void) => {
        ipcHandlers.set(channel, handler)
      }),
      send: ipcSend,
      invoke: vi.fn(),
    },
  }))

  vi.doMock('@/services/api', () => ({
    api: {
      notes: { getNotesById: vi.fn() },
      snippets: { getSnippetsById: vi.fn() },
    },
  }))

  vi.doMock('@/router', () => ({
    RouterName: {
      main: 'main',
      notesGraph: 'notes-graph',
      notesSpace: 'notes-space',
      notesPresentation: 'notes-space/presentation',
    },
    router: {
      currentRoute: ref({ name: routeName }),
      push: vi.fn(async () => undefined),
    },
  }))

  vi.doMock('@/spaceDefinitions', () => ({
    getActiveSpaceId: vi.fn(() => activeSpace),
  }))

  vi.doMock('../deepLinks', () => ({
    handleDeepLink: vi.fn(async () => undefined),
  }))

  const { registerSystemListeners } = await import('../system')

  registerSystemListeners()

  return {
    flushMathWrites,
    flushNoteUpdates,
    flushPendingDrawingWrites,
    flushPendingNoteContent,
    flushSnippetUpdates,
    hasBusyMathWrites,
    getNotesGraph,
    getFolders,
    getTags,
    getNoteFolders,
    getNotes,
    getNoteTags,
    getSnippets,
    hasBusyContentUpdates,
    hasBusyNoteContentUpdates,
    hasBusyNoteUpdates,
    reloadMathFromDisk,
    refreshHttpSpaceFromDisk,
    refreshSelectedNote,
    refreshSelectedSnippet,
    ipcHandlers,
    ipcSend,
    isCodeSpaceInitialized,
    isHttpSpaceInitialized,
    isNotesSpaceInitialized,
    normalizeCodeSelectionState,
    normalizeNotesSelectionState,
    refreshSemanticIndexingStatus,
    setSemanticIndexingStatus,
    shouldSkipStorageSyncRefresh,
    storageSyncBusy,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('registerSystemListeners', () => {
  it('requests the semantic indexing status and applies its progress events', async () => {
    const {
      ipcHandlers,
      refreshSemanticIndexingStatus,
      setSemanticIndexingStatus,
    } = await setup(null)
    expect(refreshSemanticIndexingStatus).toHaveBeenCalledTimes(1)
    const payload = {
      source: 'builtin',
      builtin: { state: 'ready' },
      index: { state: 'indexing', done: 1, total: 2 },
    }
    ipcHandlers.get('system:ai:semantic-progress')?.(undefined, payload)
    expect(setSemanticIndexingStatus).toHaveBeenCalledWith(payload)
  })

  it('paces busy retries after the max wait elapses', async () => {
    const context = await setup('tools')
    context.storageSyncBusy.value = true

    context.ipcHandlers.get('system:storage-synced')?.(undefined)

    // Дожидаемся истечения max-wait (1.5 c) в busy-состоянии.
    await vi.advanceTimersByTimeAsync(1600)

    // После max-wait busy-ретрай обязан идти с полной debounce-паузой, а не
    // раскручивать setTimeout(0)-петлю: за 900 мс не больше трёх проверок.
    const callsBefore = context.shouldSkipStorageSyncRefresh.mock.calls.length
    await vi.advanceTimersByTimeAsync(900)
    const retryCalls
      = context.shouldSkipStorageSyncRefresh.mock.calls.length - callsBefore

    expect(retryCalls).toBeGreaterThan(0)
    expect(retryCalls).toBeLessThanOrEqual(3)
  })

  it('invalidates space initialization after storage sync', async () => {
    const context = await setup('tools')

    context.ipcHandlers.get('system:storage-synced')?.(undefined)
    await vi.advanceTimersByTimeAsync(300)

    expect(context.isCodeSpaceInitialized.value).toBe(false)
    expect(context.isNotesSpaceInitialized.value).toBe(false)
    expect(context.isHttpSpaceInitialized.value).toBe(false)
    expect(context.getFolders).not.toHaveBeenCalled()
    expect(context.getSnippets).not.toHaveBeenCalled()
    expect(context.getNoteFolders).not.toHaveBeenCalled()
    expect(context.getNotes).not.toHaveBeenCalled()
    expect(context.getNoteTags).not.toHaveBeenCalled()
  })

  it('refreshes code space through tags and normalized selection state', async () => {
    const context = await setup('code')

    context.ipcHandlers.get('system:storage-synced')?.(undefined)
    await vi.advanceTimersByTimeAsync(300)

    expect(context.getFolders).toHaveBeenCalledTimes(1)
    expect(context.getTags).toHaveBeenCalledTimes(1)
    expect(context.normalizeCodeSelectionState).toHaveBeenCalledTimes(1)
    expect(context.getSnippets).toHaveBeenCalledTimes(1)
  })

  it('refreshes notes space through tags and normalized selection state', async () => {
    const context = await setup('notes')

    context.ipcHandlers.get('system:storage-synced')?.(undefined)
    await vi.advanceTimersByTimeAsync(300)

    expect(context.getNoteFolders).toHaveBeenCalledTimes(1)
    expect(context.getNoteTags).toHaveBeenCalledTimes(1)
    expect(context.normalizeNotesSelectionState).toHaveBeenCalledTimes(1)
    expect(context.getNotes).toHaveBeenCalledTimes(1)
  })

  it('refreshes http space from disk', async () => {
    const context = await setup('http')

    context.ipcHandlers.get('system:storage-synced')?.(undefined)
    await vi.advanceTimersByTimeAsync(300)

    expect(context.refreshHttpSpaceFromDisk).toHaveBeenCalledTimes(1)
    expect(context.isHttpSpaceInitialized.value).toBe(false)
    expect(context.getFolders).not.toHaveBeenCalled()
    expect(context.getNoteFolders).not.toHaveBeenCalled()
  })

  it('ignores storage sync events for unrelated spaces', async () => {
    const context = await setup('notes')

    context.ipcHandlers.get('system:storage-synced')?.(undefined, {
      spaces: ['code'],
    })
    await vi.advanceTimersByTimeAsync(300)

    expect(context.isCodeSpaceInitialized.value).toBe(false)
    expect(context.isNotesSpaceInitialized.value).toBe(true)
    expect(context.getNotes).not.toHaveBeenCalled()
    expect(context.refreshSelectedNote).not.toHaveBeenCalled()
  })

  it('passes guarded canApply callbacks to refreshSelectedNote and refreshSelectedSnippet', async () => {
    const notesContext = await setup('notes')
    notesContext.ipcHandlers.get('system:storage-synced')?.(undefined, {
      spaces: ['notes'],
    })
    await vi.advanceTimersByTimeAsync(300)

    expect(notesContext.refreshSelectedNote).toHaveBeenCalledTimes(1)
    const noteCanApply = notesContext.refreshSelectedNote.mock
      .calls[0]?.[0] as unknown as (() => boolean) | undefined
    expect(typeof noteCanApply).toBe('function')
    expect(noteCanApply?.()).toBe(true)
    notesContext.hasBusyNoteContentUpdates.mockReturnValue(true)
    expect(noteCanApply?.()).toBe(false)
    notesContext.hasBusyNoteContentUpdates.mockReturnValue(false)
    notesContext.hasBusyNoteUpdates.mockReturnValue(true)
    expect(noteCanApply?.()).toBe(false)

    const codeContext = await setup('code')
    codeContext.ipcHandlers.get('system:storage-synced')?.(undefined, {
      spaces: ['code'],
    })
    await vi.advanceTimersByTimeAsync(300)

    expect(codeContext.refreshSelectedSnippet).toHaveBeenCalledTimes(1)
    const snippetCanApply = codeContext.refreshSelectedSnippet.mock
      .calls[0]?.[0] as unknown as (() => boolean) | undefined
    expect(typeof snippetCanApply).toBe('function')
    expect(snippetCanApply?.()).toBe(true)
    codeContext.hasBusyContentUpdates.mockReturnValue(true)
    expect(snippetCanApply?.()).toBe(false)
  })
})

it('requests a post-sync graph refresh instead of joining a pre-sync read', async () => {
  const context = await setup('notes', 'notes-graph')
  context.ipcHandlers.get('system:storage-synced')?.(undefined)
  await vi.advanceTimersByTimeAsync(300)
  expect(context.getNotesGraph).toHaveBeenCalledExactlyOnceWith({
    fresh: true,
  })
})

it('flushes math, snippets, note content, note metadata, and drawings on system:confirm-leave', async () => {
  const context = await setup('notes')
  await context.ipcHandlers.get('system:confirm-leave')?.(undefined, { id: 3 })

  expect(context.flushMathWrites).toHaveBeenCalledOnce()
  expect(context.flushSnippetUpdates).toHaveBeenCalledOnce()
  expect(context.flushPendingNoteContent).toHaveBeenCalledOnce()
  expect(context.flushNoteUpdates).toHaveBeenCalledOnce()
  expect(context.flushPendingDrawingWrites).toHaveBeenCalledOnce()
  expect(context.ipcSend).toHaveBeenCalledExactlyOnceWith(
    'system:confirm-leave-result',
    { id: 3, allowed: true },
  )
})

it('defers storage-synced refresh while math notebook writes are busy', async () => {
  const context = await setup('math')
  context.hasBusyMathWrites.mockReturnValue(true)

  context.ipcHandlers.get('system:storage-synced')?.(undefined, {
    spaces: ['math'],
  })
  await vi.advanceTimersByTimeAsync(900)
  expect(context.reloadMathFromDisk).not.toHaveBeenCalled()

  context.hasBusyMathWrites.mockReturnValue(false)
  await vi.advanceTimersByTimeAsync(300)
  expect(context.reloadMathFromDisk).toHaveBeenCalledOnce()
})
