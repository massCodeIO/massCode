import type { AiSemanticProgress } from '~/shared/aiSemantic'
import type { GlobalPickerNavigatePayload } from '~/shared/globalPicker'
import {
  type CloudDownloadStatus,
  normalizeCodeSelectionState,
  normalizeNotesSelectionState,
  useApp,
  useCloudDownloads,
  useDrawings,
  useFolders,
  useHttpApp,
  useHttpSpaceInit,
  useMathNotebook,
  useNoteContent,
  useNoteFolders,
  useNotes,
  useNotesApp,
  useNotesDashboard,
  useNotesGraph,
  useNoteTags,
  useNoteUpdate,
  useSemanticIndexing,
  useSnippets,
  useSnippetUpdate,
  useSonner,
  useStorageMutation,
  useTags,
} from '@/composables'
import { notifyStorageSynced } from '@/composables/useStorageMutation'
import { i18n, ipc } from '@/electron'
import { router, RouterName } from '@/router'
import { getActiveSpaceId } from '@/spaceDefinitions'
import { retryNotesAssetImages } from '@/utils/notesAssetHydration'
import { repository } from '../../../../package.json'
import { handleDeepLink, openSnippetDeepLink } from './deepLinks'
import { registerLifecycleListener } from './lifecycle'

const { state, isCodeSpaceInitialized } = useApp()
const { isHttpSpaceInitialized } = useHttpApp()
const { getFolders } = useFolders()
const { getTags } = useTags()
const {
  selectFirstSnippet,
  displayedSnippets,
  getSnippets,
  refreshSelectedSnippet,
} = useSnippets()
const {
  hasBusyContentUpdates,
  flushPendingUpdates: flushSnippetUpdates,
} = useSnippetUpdate()
const { flushPendingNoteContent } = useNoteContent()
const {
  flushPendingUpdates: flushNoteUpdates,
  hasBusyNoteUpdates,
} = useNoteUpdate()
const { shouldSkipStorageSyncRefresh } = useStorageMutation()
const {
  reloadFromDisk: reloadMathFromDisk,
  markStale: markMathStale,
  flushPendingWrites: flushMathWrites,
  hasBusyMathWrites,
} = useMathNotebook()
const {
  reloadFromDisk: reloadDrawingsFromDisk,
  flushPendingDrawingWrites,
  hasBusyDrawingUpdates,
  markDrawingsStale,
} = useDrawings()
const { refreshHttpSpaceFromDisk } = useHttpSpaceInit()
const { isNotesSpaceInitialized } = useNotesApp()
const { getNoteFolders } = useNoteFolders()
const { hasBusyNoteContentUpdates, getNotes, refreshSelectedNote } = useNotes()
const { getNoteTags } = useNoteTags()
const { getNotesDashboard } = useNotesDashboard()
const { getNotesGraph } = useNotesGraph()
const { sonner } = useSonner()
const { refreshCloudDownloadStatus, setCloudDownloadStatus }
  = useCloudDownloads()
const { refreshSemanticIndexingStatus, setSemanticIndexingStatus }
  = useSemanticIndexing()
// Верхняя граница дебаунса refresh: облачная докачка большого vault даёт
// поток storage-synced событий, который иначе бесконечно сбрасывал бы
// debounce и откладывал обновление списка (облачные иконки висели бы до
// перезапуска). Даже под непрерывным потоком refresh выполняется не позже
// этой паузы после первого необработанного события.
const STORAGE_SYNC_MAX_WAIT_MS = 1500
const STORAGE_SYNC_DEBOUNCE_MS = 300

let storageSyncDebounceTimer: ReturnType<typeof setTimeout> | null = null
let firstPendingRefreshAt: number | null = null
let pendingSyncedSpaces: Set<string> | 'all' | null = null

async function refreshCodeSpace() {
  const selectedSnippetId = state.snippetId

  await getFolders(false)
  await getTags()
  // Список перезапрашивается явно: облачная докачка снимает
  // pendingCloudDownload и наполняет контент уже показанных записей,
  // но их id не меняются, поэтому реактивность сама не сработает.
  await getSnippets()
  await refreshSelectedSnippet(() => !hasBusyContentUpdates())
  await normalizeCodeSelectionState()

  if (!selectedSnippetId) {
    return
  }

  const snippetExists = displayedSnippets.value?.some(
    snippet => snippet.id === selectedSnippetId,
  )

  if (!snippetExists) {
    selectFirstSnippet()
  }
}

async function refreshAfterStorageSync() {
  const syncedSpaces = pendingSyncedSpaces ?? 'all'
  pendingSyncedSpaces = null
  const hasSpace = (space: string) =>
    syncedSpaces === 'all' || syncedSpaces.has(space)

  const activeSpace = getActiveSpaceId()
  if (hasSpace('code'))
    isCodeSpaceInitialized.value = false
  if (hasSpace('notes'))
    isNotesSpaceInitialized.value = false
  if (hasSpace('http'))
    isHttpSpaceInitialized.value = false
  if (hasSpace('drawings'))
    markDrawingsStale()
  if (hasSpace('math') && activeSpace !== 'math')
    markMathStale()

  if (!hasSpace(activeSpace ?? 'code')) {
    return
  }

  switch (activeSpace) {
    case 'math':
      await reloadMathFromDisk()
      break
    case 'drawings':
      await reloadDrawingsFromDisk()
      break
    case 'notes':
      await getNoteFolders()
      await getNoteTags()
      // См. комментарий в refreshCodeSpace: список и контент открытой
      // заметки перезапрашиваются явно после облачной докачки.
      await getNotes()
      await refreshSelectedNote(
        () => !hasBusyNoteContentUpdates() && !hasBusyNoteUpdates(),
      )
      await normalizeNotesSelectionState()

      if (router.currentRoute.value.name === RouterName.notesDashboard) {
        await getNotesDashboard()
      }

      if (router.currentRoute.value.name === RouterName.notesGraph) {
        await getNotesGraph({ fresh: true })
      }
      break
    case 'http':
      await refreshHttpSpaceFromDisk()
      break
    case 'tools':
      break
    case 'code':
    default:
      await refreshCodeSpace()
      break
  }
}

function scheduleStorageSyncRefresh(delayOverride?: number) {
  const now = Date.now()
  if (firstPendingRefreshAt === null) {
    firstPendingRefreshAt = now
  }

  if (storageSyncDebounceTimer) {
    clearTimeout(storageSyncDebounceTimer)
    storageSyncDebounceTimer = null
  }

  const waitedTooLong = now - firstPendingRefreshAt >= STORAGE_SYNC_MAX_WAIT_MS
  const delay = delayOverride ?? (waitedTooLong ? 0 : STORAGE_SYNC_DEBOUNCE_MS)

  storageSyncDebounceTimer = setTimeout(() => {
    storageSyncDebounceTimer = null

    if (
      shouldSkipStorageSyncRefresh()
      || hasBusyContentUpdates()
      || hasBusyNoteContentUpdates()
      || hasBusyNoteUpdates()
      || hasBusyMathWrites()
      || hasBusyDrawingUpdates()
    ) {
      // Busy-состояние временное (несохранённые правки): ждём его конца, но
      // firstPendingRefreshAt не сбрасываем, чтобы max-wait продолжал идти.
      // Ретрай всегда с ненулевой паузой: после max-wait нулевая задержка
      // раскрутила бы setTimeout(0)-петлю на всё время редактирования.
      scheduleStorageSyncRefresh(STORAGE_SYNC_DEBOUNCE_MS)
      return
    }

    firstPendingRefreshAt = null
    refreshAfterStorageSync().catch((error) => {
      console.error('Failed to refresh after storage sync:', error)
    })
  }, delay)
}

export function registerSystemListeners() {
  registerLifecycleListener(
    flushMathWrites,
    flushSnippetUpdates,
    flushPendingNoteContent,
    flushNoteUpdates,
    flushPendingDrawingWrites,
  )
  ipc.on('system:deep-link', async (_, url: string) => {
    try {
      await handleDeepLink(url)
    }
    catch (error) {
      console.error(error)
    }
  })

  ipc.on('system:update-available', () => {
    sonner({
      message: i18n.t('messages:update.availableToast'),
      type: 'success',
      action: {
        label: i18n.t('messages:update.goToGitHub'),
        onClick: () => {
          ipc.invoke(
            'system:open-external',
            `${repository}/releases?ref=masscode-app`,
          )
        },
      },
    })
  })

  ipc.on('system:update-downloaded', (_, payload: { version: string }) => {
    sonner({
      message: i18n.t('messages:update.downloaded', {
        version: payload.version,
      }),
      type: 'success',
      action: {
        label: i18n.t('messages:update.restart'),
        onClick: () => {
          ipc.invoke('system:install-update', null)
        },
      },
    })
  })

  ipc.on('system:storage-synced', (_, payload?: { spaces?: string[] }) => {
    if (payload?.spaces && payload.spaces.length > 0) {
      if (pendingSyncedSpaces !== 'all') {
        if (pendingSyncedSpaces === null) {
          pendingSyncedSpaces = new Set(payload.spaces)
        }
        else {
          for (const space of payload.spaces) {
            pendingSyncedSpaces.add(space)
          }
        }
      }
    }
    else {
      pendingSyncedSpaces = 'all'
    }
    scheduleStorageSyncRefresh()
    notifyStorageSynced(payload?.spaces)
  })

  ipc.on('system:notes-asset-ready', (_, fileName: unknown) => {
    if (typeof fileName === 'string') {
      retryNotesAssetImages(document, fileName)
    }
  })

  ipc.on(
    'system:cloud-download-progress',
    (_, payload: CloudDownloadStatus) => {
      setCloudDownloadStatus(payload)
    },
  )

  // Начальное состояние очереди докачки: события прогресса, отправленные
  // до загрузки renderer, могли быть пропущены.
  refreshCloudDownloadStatus().catch((error) => {
    console.error('Failed to get cloud download status:', error)
  })

  ipc.on('system:ai:semantic-progress', (_, payload: AiSemanticProgress) => {
    setSemanticIndexingStatus(payload)
  })

  refreshSemanticIndexingStatus().catch((error) => {
    console.error('Failed to get semantic indexing status:', error)
  })

  ipc.on(
    'system:global-picker:navigate-snippet',
    async (_, payload: GlobalPickerNavigatePayload) => {
      if (!payload || !Number.isInteger(payload.snippetId))
        return
      await openSnippetDeepLink(payload.snippetId)
      if (
        payload.contentIndex !== undefined
        && Number.isInteger(payload.contentIndex)
        && payload.contentIndex >= 0
      ) {
        state.snippetContentIndex = payload.contentIndex
      }
    },
  )

  ipc.on('system:error', (_, payload) => {
    console.error(`[system][${payload.context}]`, payload)
  })
}
