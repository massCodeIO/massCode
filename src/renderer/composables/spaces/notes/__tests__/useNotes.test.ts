import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, reactive, ref, shallowRef, watch } from 'vue'

globalThis.computed = computed
globalThis.reactive = reactive
globalThis.ref = ref
globalThis.shallowRef = shallowRef
globalThis.watch = watch

interface SetupOptions {
  confirmed?: boolean
  folderId?: number
  isSearch?: boolean
  libraryFilter?: string
  nextNotes?: Array<{
    id: number
    folder?: { id: number } | null
    name?: string
  }>
  noteId?: number
  searchQuery?: string
  tagId?: number
}

async function setup(options: SetupOptions = {}) {
  vi.resetModules()

  const notesState = reactive<{
    folderId?: number
    libraryFilter?: string
    noteId?: number
    tagId?: number
  }>({
    folderId: options.folderId,
    libraryFilter: options.libraryFilter ?? 'today',
    noteId: options.noteId ?? 1,
    tagId: options.tagId,
  })
  const notesCreateKind = ref<'note' | 'task'>('note')
  const isSearch = ref(options.isSearch ?? false)
  const searchQuery = ref(options.searchQuery ?? '')
  const hideCompletedTasks = ref(false)
  const nextNotes = options.nextNotes ?? [{ id: 2 }]
  const markPersistedStorageMutation = vi.fn()
  const patchNotesByIdProperties = vi.fn(async () => undefined)
  const postNotesTasksCleanup = vi.fn(async () => ({ data: { count: 1 } }))
  const getNotes = vi.fn(async () => ({ data: nextNotes }))
  const getNotesById = vi.fn(async (id: string) => ({
    data: { id: Number(id) },
  }))
  const postNotes = vi.fn(async () => ({ data: { id: 7 } }))
  const patchNotesById = vi.fn(async () => undefined)
  const patchNotesByIdContent = vi.fn(async () => undefined)
  const postNotesByIdTagsByTagId = vi.fn(async () => undefined)
  const sonner = vi.fn()
  const invoke = vi.fn(async () => ({
    status: 'done',
    count: 1,
    receiptId: 'private-cleanup',
  }))

  vi.doMock('@/composables/useContentSort', () => ({
    useContentSort: () => ({
      getContentSortQuery: vi.fn(() => ({})),
    }),
  }))

  vi.doMock('@/composables/useDialog', () => ({
    useDialog: () => ({
      confirm: vi.fn(async () => options.confirmed ?? true),
    }),
  }))

  vi.doMock('@/composables/useDonations', () => ({
    useDonations: () => ({
      incrementCopy: vi.fn(),
      incrementCreated: vi.fn(),
    }),
  }))

  vi.doMock('@/composables/useStorageMutation', () => ({
    markPersistedStorageMutation,
  }))

  vi.doMock('@/composables/useSonner', () => ({
    useSonner: () => ({
      sonner,
    }),
  }))

  vi.doMock('@/electron', () => ({
    ipc: { invoke },
    store: { preferences: { get: () => '/vault' } },
    i18n: {
      t: (key: string) => key,
    },
  }))

  vi.doMock('@/utils', () => ({
    getContiguousSelection: vi.fn(() => []),
  }))

  vi.doMock('~/renderer/services/api', () => ({
    api: {
      notes: {
        deleteNotesById: vi.fn(),
        deleteNotesTrash: vi.fn(),
        deleteNotesByIdTagsByTagId: vi.fn(),
        getNotes,
        getNotesById,
        patchNotesById,
        patchNotesByIdContent,
        patchNotesByIdProperties,
        postNotes,
        postNotesByIdTagsByTagId,
        postNotesTasksCleanup,
      },
    },
  }))

  vi.doMock('../useNoteContent', () => ({
    useNoteContent: () => ({
      hasBusyNoteContentUpdates: ref(false),
      updateNoteContent: vi.fn(),
    }),
  }))

  vi.doMock('../useNotesApp', () => ({
    useNotesApp: () => ({
      focusNoteNameInput: vi.fn(),
      hideCompletedTasks,
      notesCreateKind,
      notesState,
    }),
  }))

  vi.doMock('../useNoteSearch', () => ({
    isSearch,
    notesBySearch: ref(),
    searchQuery,
  }))

  const { selectedNoteIds, useNotes } = await import('../useNotes')

  return {
    hideCompletedTasks,
    invoke,
    getNotes,
    getNotesById,
    markPersistedStorageMutation,
    notesState,
    patchNotesById,
    patchNotesByIdContent,
    patchNotesByIdProperties,
    postNotes,
    postNotesByIdTagsByTagId,
    postNotesTasksCleanup,
    searchQuery,
    selectedNoteIds,
    sonner,
    useNotes,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('useNotes', () => {
  it('keeps a loaded editor readable while a guarded refresh checks and applies its new baseline', async () => {
    const context = await setup({ noteId: 5 })
    const notes = context.useNotes()
    await notes.refreshSelectedNote()
    let finish!: (value: { data: { id: number, content: string } }) => void
    context.getNotesById.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve
        }),
    )
    // NotesEditorPane exposes its snapshot only while the record is ready.
    const readEditor = () =>
      notes.selectedNoteRecordStatus.value === 'ready'
        ? notes.displayedNoteRecord.value
        : undefined
    const current = readEditor()
    const refreshing = notes.refreshSelectedNote(
      () => readEditor() === current,
    )
    expect(readEditor()).toBe(current)
    finish({ data: { id: 5, content: 'restored baseline' } })
    expect(await refreshing).toBe(true)
    expect(notes.displayedNoteRecord.value?.content).toBe('restored baseline')
    expect(notes.selectedNoteRecordStatus.value).toBe('ready')
  })

  it('preserves the displayed note when a guarded refresh becomes stale during its GET', async () => {
    const context = await setup({ noteId: 5 })
    const notes = context.useNotes()
    await notes.refreshSelectedNote()
    let accept = true
    let finish!: (value: { data: { id: number, content: string } }) => void
    context.getNotesById.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve
        }),
    )
    const refreshing = notes.refreshSelectedNote(() => accept)
    const current = notes.displayedNoteRecord.value!
    current.content = 'new manual input'
    accept = false
    finish({ data: { id: 5, content: 'outdated persisted text' } })
    expect(await refreshing).toBe(false)
    expect(notes.displayedNoteRecord.value).toBe(current)
    expect(notes.displayedNoteRecord.value?.content).toBe('new manual input')
    expect(notes.selectedNoteRecordStatus.value).toBe('ready')
  })

  it('keeps selected note aligned while loading and after an error', async () => {
    const context = await setup({ noteId: 5 })
    const notes = context.useNotes()
    await notes.refreshSelectedNote()
    await notes.getNotes()
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => {})

    let rejectRequest!: (reason: Error) => void
    context.getNotesById.mockImplementationOnce(
      () => new Promise((_resolve, reject) => (rejectRequest = reject)),
    )

    context.notesState.noteId = 2

    expect(notes.selectedNoteRecordStatus.value).toBe('loading')
    expect(notes.selectedNote.value?.id).toBe(2)
    expect(notes.displayedNoteRecord.value?.id).toBe(5)

    rejectRequest(new Error('network'))
    await vi.waitFor(() => {
      expect(notes.selectedNoteRecordStatus.value).toBe('error')
      expect(notes.selectedNote.value?.id).toBe(2)
      expect(notes.displayedNoteRecord.value?.id).toBe(5)
    })

    await notes.retrySelectedNote()
    expect(notes.selectedNote.value?.id).toBe(2)
    expect(notes.displayedNoteRecord.value?.id).toBe(2)

    context.notesState.noteId = undefined
    expect(notes.displayedNoteRecord.value).toBeUndefined()
    consoleError.mockRestore()
  })

  it('exposes loading, error and ready states for the selected full record', async () => {
    const context = await setup({ noteId: 5 })
    const notes = context.useNotes()
    const error = new Error('network')
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => {})
    context.getNotesById.mockRejectedValueOnce(error)

    const request = notes.refreshSelectedNote()

    expect(notes.selectedNoteRecordStatus.value).toBe('loading')
    await request
    expect(notes.selectedNoteRecordStatus.value).toBe('error')

    await notes.retrySelectedNote()

    expect(context.getNotesById).toHaveBeenCalledTimes(2)
    expect(notes.selectedNoteRecordStatus.value).toBe('ready')
    consoleError.mockRestore()
  })

  it('selects the first note after property updates remove the current note from the active list', async () => {
    const context = await setup({
      nextNotes: [{ id: 2 }],
      noteId: 1,
    })

    await context.useNotes().updateNoteProperties(1, {
      properties: { status: 'done' },
    })

    expect(context.patchNotesByIdProperties).toHaveBeenCalledWith('1', {
      properties: { status: 'done' },
    })
    expect(context.getNotes).toHaveBeenCalledWith({
      propertyDue: 'today',
      propertyStatusNot: 'done',
      propertyType: 'task',
    })
    expect(context.notesState.noteId).toBe(2)
    expect(context.selectedNoteIds.value).toEqual([2])
  })

  it('keeps the current selection when property updates leave it in the active list', async () => {
    const context = await setup({
      nextNotes: [{ id: 1 }, { id: 2 }],
      noteId: 1,
    })

    await context.useNotes().updateNoteProperties(1, {
      properties: { priority: 'high' },
    })

    expect(context.notesState.noteId).toBe(1)
    expect(context.selectedNoteIds.value).toEqual([1])
  })

  it('creates a task and switches task-only filters to the task list', async () => {
    const context = await setup({
      libraryFilter: 'today',
      nextNotes: [{ id: 7, folder: null, name: 'Created Task' }],
    })

    await context.useNotes().createTaskAndSelect()

    expect(context.postNotes).toHaveBeenCalledWith({
      folderId: null,
      name: 'notes.untitled 1',
      properties: {
        status: 'todo',
        type: 'task',
      },
    })
    expect(context.notesState.libraryFilter).toBe('tasks')
    expect(context.notesState.noteId).toBe(7)
    expect(context.selectedNoteIds.value).toEqual([7])
  })

  it('creates a note and switches task filters to all notes', async () => {
    const context = await setup({
      libraryFilter: 'tasks',
      nextNotes: [{ id: 7, folder: null, name: 'Created Note' }],
    })

    await context.useNotes().createNoteAndSelect()

    expect(context.postNotes).toHaveBeenCalledWith({
      folderId: null,
      name: 'notes.untitled 1',
    })
    expect(context.notesState.libraryFilter).toBe('all')
    expect(context.notesState.noteId).toBe(7)
  })

  it('duplicates note fields, content and tags with a unique sibling name', async () => {
    const context = await setup({
      folderId: 4,
      libraryFilter: 'all',
      nextNotes: [
        { id: 1, folder: { id: 4 }, name: 'Plan' },
        { id: 2, folder: { id: 4 }, name: 'Plan - copy' },
        { id: 3, folder: { id: 4 }, name: 'Plan - copy 2' },
      ],
    })
    const apiModule = await import('~/renderer/services/api')
    vi.mocked(apiModule.api.notes.getNotesById).mockResolvedValueOnce({
      data: {
        content: '# Plan',
        description: 'Release plan',
        folder: { id: 4, name: 'Projects' },
        id: 1,
        name: 'Plan',
        properties: { priority: 'high', type: 'task' },
        tags: [
          { id: 8, name: 'work' },
          { id: 9, name: 'release' },
        ],
      },
    } as never)

    const id = await context.useNotes().duplicateNote(1)

    expect(id).toBe(7)
    expect(context.postNotes).toHaveBeenCalledWith({
      folderId: 4,
      name: 'Plan - copy 3',
      properties: { priority: 'high', type: 'task' },
    })
    expect(context.patchNotesById).toHaveBeenCalledWith('7', {
      description: 'Release plan',
    })
    expect(context.patchNotesByIdContent).toHaveBeenCalledWith('7', {
      content: '# Plan',
    })
    expect(context.postNotesByIdTagsByTagId.mock.calls).toEqual([
      ['7', '8'],
      ['7', '9'],
    ])
    expect(context.markPersistedStorageMutation).toHaveBeenCalledOnce()
    expect(context.getNotes).toHaveBeenCalledTimes(2)
    expect(context.getNotes).toHaveBeenLastCalledWith({ folderId: 4 })
  })

  it.each([
    ['cloud-pending', { pendingCloudDownload: true }, true],
    ['deleted', { isDeleted: 1 }, false],
  ])('does not duplicate a %s note', async (_, sourceState, expectsWarning) => {
    const context = await setup({ libraryFilter: 'all' })
    const apiModule = await import('~/renderer/services/api')
    vi.mocked(apiModule.api.notes.getNotesById).mockResolvedValueOnce({
      data: {
        content: '# Plan',
        description: null,
        folder: null,
        id: 1,
        isDeleted: 0,
        name: 'Plan',
        properties: {},
        tags: [],
        ...sourceState,
      },
    } as never)

    const id = await context.useNotes().duplicateNote(1)

    expect(id).toBeUndefined()
    expect(context.postNotes).not.toHaveBeenCalled()
    expect(context.markPersistedStorageMutation).not.toHaveBeenCalled()
    expect(context.sonner).toHaveBeenCalledTimes(expectsWarning ? 1 : 0)
  })

  it('switches Favorites to All before refreshing a duplicated note', async () => {
    const context = await setup({
      libraryFilter: 'favorites',
      nextNotes: [{ id: 1, folder: null, name: 'Plan' }],
    })
    const apiModule = await import('~/renderer/services/api')
    vi.mocked(apiModule.api.notes.getNotesById).mockResolvedValueOnce({
      data: {
        content: '',
        description: null,
        folder: null,
        id: 1,
        isDeleted: 0,
        name: 'Plan',
        properties: {},
        tags: [],
      },
    } as never)

    await context.useNotes().duplicateNote(1)

    expect(context.notesState.libraryFilter).toBe('all')
    expect(context.getNotes).toHaveBeenLastCalledWith({ isDeleted: 0 })
  })

  it('combines search with the selected tag context', async () => {
    const context = await setup({
      isSearch: true,
      searchQuery: 'migration',
      tagId: 12,
    })

    await context.useNotes().getNotes()

    expect(context.getNotes).toHaveBeenCalledWith({
      search: 'migration',
      tagId: 12,
    })
  })

  it('combines search with task library filters', async () => {
    const context = await setup({
      isSearch: true,
      libraryFilter: 'today',
      searchQuery: 'release',
    })

    await context.useNotes().getNotes()

    expect(context.getNotes).toHaveBeenCalledWith({
      propertyDue: 'today',
      propertyStatusNot: 'done',
      propertyType: 'task',
      search: 'release',
    })
  })

  it.each([
    ['folders', { folderId: 4 }, { folderId: 4, hideCompletedTasks: 1 }],
    ['tasks', { libraryFilter: 'tasks' }, { propertyType: 'task', hideCompletedTasks: 1 }],
    ['all', { libraryFilter: 'all' }, { isDeleted: 0, hideCompletedTasks: 1 }],
    ['inbox', { libraryFilter: 'inbox' }, { isInbox: 1, hideCompletedTasks: 1 }],
    ['favorites', { libraryFilter: 'favorites' }, { isFavorites: 1, hideCompletedTasks: 1 }],
    ['tag', { tagId: 12 }, { tagId: 12, hideCompletedTasks: 1 }],
  ])(
    'applies hideCompletedTasks=1 in %s view when hideCompletedTasks is enabled',
    async (_, setupOptions, expectedQuery) => {
      const context = await setup(setupOptions)
      context.hideCompletedTasks.value = true

      await context.useNotes().getNotes()

      expect(context.getNotes).toHaveBeenCalledWith(expectedQuery)
    },
  )

  it.each([
    ['completed', { libraryFilter: 'completed' }, { propertyStatus: 'done', propertyType: 'task' }],
    ['trash', { libraryFilter: 'trash' }, { isDeleted: 1 }],
  ])(
    'never hides completed tasks in %s view even when hideCompletedTasks is enabled',
    async (_, setupOptions, expectedQuery) => {
      const context = await setup(setupOptions)
      context.hideCompletedTasks.value = true

      await context.useNotes().getNotes()
      await context.useNotes().getNotes(expectedQuery)

      expect(context.getNotes).toHaveBeenNthCalledWith(1, expectedQuery)
      expect(context.getNotes).toHaveBeenNthCalledWith(2, expectedQuery)
    },
  )

  it('never hides completed tasks when explicit trash or completed queries are passed from other scopes', async () => {
    const context = await setup({ folderId: 4, libraryFilter: 'all' })
    context.hideCompletedTasks.value = true

    await context.useNotes().getNotes({ folderId: 4, isDeleted: 1 })
    await context.useNotes().getNotes({
      propertyStatus: 'done',
      propertyType: 'task',
      search: 'done',
    })

    expect(context.getNotes).toHaveBeenNthCalledWith(1, {
      folderId: 4,
      isDeleted: 1,
    })
    expect(context.getNotes).toHaveBeenNthCalledWith(2, {
      propertyStatus: 'done',
      propertyType: 'task',
      search: 'done',
    })
  })

  it('does not apply hideCompletedTasks when hideCompletedTasks is disabled', async () => {
    const context = await setup({ folderId: 4 })
    context.hideCompletedTasks.value = false

    await context.useNotes().getNotes()
    await context.useNotes().getNotes({ propertyType: 'task' })

    expect(context.getNotes).toHaveBeenNthCalledWith(1, { folderId: 4 })
    expect(context.getNotes).toHaveBeenNthCalledWith(2, { propertyType: 'task' })
  })

  it('applies hideCompletedTasks during search in working views but not in completed or trash', async () => {
    const tasksContext = await setup({
      isSearch: true,
      libraryFilter: 'tasks',
      searchQuery: 'release',
    })
    tasksContext.hideCompletedTasks.value = true
    await tasksContext.useNotes().getNotes()
    expect(tasksContext.getNotes).toHaveBeenCalledWith({
      hideCompletedTasks: 1,
      propertyType: 'task',
      search: 'release',
    })

    const completedContext = await setup({
      isSearch: true,
      libraryFilter: 'completed',
      searchQuery: 'release',
    })
    completedContext.hideCompletedTasks.value = true
    await completedContext.useNotes().getNotes()
    expect(completedContext.getNotes).toHaveBeenCalledWith({
      propertyStatus: 'done',
      propertyType: 'task',
      search: 'release',
    })

    const trashContext = await setup({
      isSearch: true,
      libraryFilter: 'trash',
      searchQuery: 'release',
    })
    trashContext.hideCompletedTasks.value = true
    await trashContext.useNotes().getNotes()
    expect(trashContext.getNotes).toHaveBeenCalledWith({
      isDeleted: 1,
      search: 'release',
    })
  })

  it('preserves explicit hideCompletedTasks=0 even when hideCompletedTasks is enabled', async () => {
    const context = await setup({ folderId: 4 })
    context.hideCompletedTasks.value = true

    await context.useNotes().getNotes({ folderId: 4, hideCompletedTasks: 0 })

    expect(context.getNotes).toHaveBeenCalledWith({
      folderId: 4,
      hideCompletedTasks: 0,
    })
  })

  it('reconciles selection after list changes hide the current note, empty the list, or hide multi-selected notes', async () => {
    const hiddenCurrent = await setup({
      nextNotes: [{ id: 2 }],
      noteId: 1,
    })
    const notes = hiddenCurrent.useNotes()
    hiddenCurrent.selectedNoteIds.value = [1, 2]
    await notes.getNotes()
    notes.reconcileSelectionAfterListChange(1)
    expect(hiddenCurrent.notesState.noteId).toBe(2)
    expect(hiddenCurrent.selectedNoteIds.value).toEqual([2])

    const emptied = await setup({
      nextNotes: [],
      noteId: 1,
    })
    const emptiedNotes = emptied.useNotes()
    emptied.selectedNoteIds.value = [1]
    await emptiedNotes.getNotes()
    emptiedNotes.reconcileSelectionAfterListChange(1)
    expect(emptied.notesState.noteId).toBeUndefined()
    expect(emptied.selectedNoteIds.value).toEqual([])

    const prunedMulti = await setup({
      nextNotes: [{ id: 2 }, { id: 3 }],
      noteId: 2,
    })
    const prunedNotes = prunedMulti.useNotes()
    prunedMulti.selectedNoteIds.value = [1, 2, 3]
    prunedNotes.lastSelectedNoteId.value = 1
    await prunedNotes.getNotes()
    prunedNotes.reconcileSelectionAfterListChange(2)
    expect(prunedMulti.notesState.noteId).toBe(2)
    expect(prunedMulti.selectedNoteIds.value).toEqual([2, 3])
    expect(prunedNotes.lastSelectedNoteId.value).toBe(3)
  })

  it('keeps duplicated completed task in Completed view when hideCompletedTasks is enabled', async () => {
    const context = await setup({
      libraryFilter: 'completed',
      nextNotes: [{ id: 1, folder: null, name: 'Done Task' }],
    })
    context.hideCompletedTasks.value = true
    const apiModule = await import('~/renderer/services/api')
    vi.mocked(apiModule.api.notes.getNotesById).mockResolvedValueOnce({
      data: {
        content: '',
        description: null,
        folder: null,
        id: 1,
        isDeleted: 0,
        name: 'Done Task',
        properties: { status: 'done', type: 'task' },
        tags: [],
      },
    } as never)

    await context.useNotes().duplicateNote(1)

    expect(context.notesState.libraryFilter).toBe('completed')
    expect(context.getNotes).toHaveBeenLastCalledWith({
      propertyStatus: 'done',
      propertyType: 'task',
    })
  })

  it('marks cleanup as persisted and selects the first note when cleanup removes the current note from the active list', async () => {
    const context = await setup({
      libraryFilter: 'completed',
      nextNotes: [{ id: 2 }],
      noteId: 1,
    })

    await context.useNotes().cleanupCompletedTasks({ skipConfirm: true })

    expect(context.markPersistedStorageMutation).toHaveBeenCalledOnce()
    expect(context.postNotesTasksCleanup).toHaveBeenCalledOnce()
    expect(context.getNotes).toHaveBeenCalledWith({
      propertyStatus: 'done',
      propertyType: 'task',
    })
    expect(context.notesState.noteId).toBe(2)
    expect(context.selectedNoteIds.value).toEqual([2])
    expect(context.sonner).toHaveBeenCalledWith({
      message: 'notes.tasks.cleanupDone',
      type: 'success',
    })
  })
})

it('retains the cleanup receipt when the native mutation succeeds but refresh fails', async () => {
  const context = await setup()
  context.getNotes.mockRejectedValueOnce(new Error('refresh failed'))
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  try {
    expect(
      await context
        .useNotes()
        .cleanupCompletedTasks({ skipConfirm: true, captureUndo: true }),
    ).toEqual({
      status: 'failed',
      count: 1,
      persisted: true,
      receiptId: 'private-cleanup',
    })
    expect(context.invoke).toHaveBeenCalledWith('system:tasks-cleanup', {
      vault: '/vault',
    })
    expect(context.postNotesTasksCleanup).not.toHaveBeenCalled()
  }
  finally {
    log.mockRestore()
  }
})
it('does not start native cleanup when confirmation is cancelled', async () => {
  const context = await setup({ confirmed: false })
  expect(
    await context.useNotes().cleanupCompletedTasks({ captureUndo: true }),
  ).toEqual({ status: 'cancelled' })
  expect(context.invoke).not.toHaveBeenCalled()
  expect(context.postNotesTasksCleanup).not.toHaveBeenCalled()
})

it('preserves displayedNoteRecord ref on updatedAt-only diff and replaces on folder or tag change', async () => {
  const context = await setup({ noteId: 5 })
  const baseNote = {
    id: 5,
    name: 'Demo',
    description: null,
    content: 'body',
    folder: { id: 1, name: 'Work' },
    tags: [{ id: 10, name: 'pin' }],
    properties: { priority: 'high' },
    isFavorites: 0,
    isDeleted: 0,
    createdAt: 100,
    updatedAt: 200,
  }
  context.getNotesById.mockResolvedValueOnce({ data: { ...baseNote } } as never)
  const notes = context.useNotes()
  await notes.refreshSelectedNote()
  const initialRef = notes.displayedNoteRecord.value

  context.getNotesById.mockResolvedValueOnce({
    data: { ...baseNote, updatedAt: 999 },
  } as never)
  await notes.refreshSelectedNote(() => true)
  expect(notes.displayedNoteRecord.value).toBe(initialRef)
  expect(notes.displayedNoteRecord.value?.updatedAt).toBe(999)

  context.getNotesById.mockResolvedValueOnce({
    data: { ...baseNote, folder: { id: 2, name: 'Personal' }, updatedAt: 1000 },
  } as never)
  await notes.refreshSelectedNote(() => true)
  expect(notes.displayedNoteRecord.value).not.toBe(initialRef)
  expect(notes.displayedNoteRecord.value?.folder?.id).toBe(2)

  const afterFolderRef = notes.displayedNoteRecord.value
  context.getNotesById.mockResolvedValueOnce({
    data: {
      ...baseNote,
      folder: { id: 2, name: 'Personal' },
      tags: [{ id: 11, name: 'other' }],
      updatedAt: 1001,
    },
  } as never)
  await notes.refreshSelectedNote(() => true)
  expect(notes.displayedNoteRecord.value).not.toBe(afterFolderRef)
  expect(notes.displayedNoteRecord.value?.tags).toEqual([
    { id: 11, name: 'other' },
  ])
})

it('retries a selected note GET when a save revision bumps while the GET is in flight', async () => {
  const context = await setup({ noteId: 5 })
  const { bumpNoteSaveRevision } = await import('../useNotes')
  let finishFirst!: (value: { data: { id: number, content: string } }) => void
  context.getNotesById
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishFirst = resolve
        }),
    )
    .mockResolvedValueOnce({ data: { id: 5, content: 'fresh' } } as never)

  const notes = context.useNotes()
  const refreshing = notes.refreshSelectedNote(() => true)
  bumpNoteSaveRevision(5)
  finishFirst({ data: { id: 5, content: 'stale' } })

  expect(await refreshing).toBe(true)
  expect(context.getNotesById).toHaveBeenCalledTimes(2)
  expect(notes.displayedNoteRecord.value?.content).toBe('fresh')
})
