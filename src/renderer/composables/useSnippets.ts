import type {
  SnippetContentsUpdate,
  SnippetItemResponse,
  SnippetsQuery,
  SnippetsResponse,
  SnippetsUpdate,
} from '~/renderer/services/api/generated'
import { useContentSort } from '@/composables/useContentSort'
import { useDonations } from '@/composables/useDonations'
import { useSonner } from '@/composables/useSonner'
import { markPersistedStorageMutation } from '@/composables/useStorageMutation'
import { i18n } from '@/electron'
import { getContiguousSelection } from '@/utils'
import { benchmarkStart } from '@/utils/benchmark'
import { HTTPError } from 'ky'
import { api } from '~/renderer/services/api'
import { useApp, useDialog, useFolders } from '.'
import { LibraryFilter } from './types'
import { scrollToSnippetIndex } from './useSnippetScroller'

interface CreateSnippetPayload {
  name?: string
}

// Список содержит фрагменты без тел, полная запись выбранного сниппета —
// с телами: value отсутствует, пока полная запись загружается.
interface SnippetContentView {
  id: number
  label: string
  language: string
  value?: string | null
}

type SnippetView = Omit<SnippetItemResponse, 'contents'> & {
  contents: SnippetContentView[]
}

export type SelectedSnippetRecordStatus =
  | 'idle'
  | 'loading'
  | 'ready'
  | 'error'

const {
  state,
  saveStateSnapshot,
  restoreStateSnapshot,
  stateSnapshots,
  focusSnippetNameInput,
} = useApp()
const { folders, getFolderByIdFromTree } = useFolders()
const { getContentSortQuery } = useContentSort()

const selectedSnippetIds = ref<number[]>(
  state.snippetId ? [state.snippetId] : [],
)
const lastSelectedSnippetId = ref<number | undefined>()

const snippets = shallowRef<SnippetsResponse>()
const snippetsBySearch = shallowRef<SnippetsResponse>()

// Список отдаёт только метаданные, поэтому полная запись выбранного
// сниппета (с телами фрагментов) загружается отдельно по id.
const selectedSnippetRecord = shallowRef<SnippetItemResponse | undefined>()
const displayedSnippetRecord = shallowRef<SnippetItemResponse | undefined>()
const displayedSnippetContent = shallowRef<SnippetContentView | undefined>()
const pendingContentReorders = reactive(new Set<number>())
const selectedSnippetRecordStatus = ref<SelectedSnippetRecordStatus>('idle')
let selectedSnippetRequestToken = 0
let contentOrderRevision = 0
const snippetSaveRevisions = new Map<number, number>()
let snippetsRequestToken = 0

function getSnippetSaveRevision(snippetId: number): number {
  return snippetSaveRevisions.get(snippetId) ?? 0
}

function bumpSnippetSaveRevision(snippetId: number): void {
  snippetSaveRevisions.set(snippetId, getSnippetSaveRevision(snippetId) + 1)
}

const searchQuery = ref('')
const isSearch = ref(false)
const isRestoreStateBlocked = ref(false)
const searchSelectedIndex = ref<number>(-1)

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function getNextIndexedName(baseName: string, existingNames: string[]): string {
  const normalizedBase = baseName.trim()
  const indexedNameRe = new RegExp(
    `^${escapeRegExp(normalizedBase)}(?:\\s+(\\d+))?$`,
    'i',
  )

  let maxIndex = 0

  existingNames.forEach((name) => {
    const match = name.trim().match(indexedNameRe)
    if (!match) {
      return
    }

    const index = match[1] ? Number(match[1]) : 0
    if (Number.isFinite(index)) {
      maxIndex = Math.max(maxIndex, index)
    }
  })

  return `${normalizedBase} ${maxIndex + 1}`
}

async function getSnippetNamesForCreate(
  folderId: number | null,
): Promise<string[]> {
  const query: SnippetsQuery = { isDeleted: 0 }
  if (folderId !== null) {
    query.folderId = folderId
  }
  else {
    query.isInbox = 1
  }
  const { data } = await api.snippets.getSnippets(query)

  return data
    .filter(snippet => (snippet.folder?.id ?? null) === folderId)
    .map(snippet => snippet.name)
}

const displayedSnippets = computed(() => {
  if (isSearch.value) {
    return snippetsBySearch.value
  }

  return snippets.value
})

const selectedSnippet = computed<SnippetView | undefined>(() => {
  if (selectedSnippetRecord.value?.id === state.snippetId) {
    return selectedSnippetRecord.value
  }

  // Пока полная запись загружается, метаданные берутся из списка,
  // чтобы заголовок и layout не мигали.
  const source = isSearch.value ? snippetsBySearch.value : snippets.value
  return source?.find(s => s.id === state.snippetId)
})

const selectedSnippetContent = computed<SnippetContentView | undefined>(() => {
  // Метаданные фрагмента (label, language) доступны сразу из списка, чтобы
  // топбар и селектор языка не мигали; value появляется, когда загрузится
  // полная запись.
  return selectedSnippet.value?.contents[state.snippetContentIndex || 0]
})

const displayedSnippet = computed<SnippetView | undefined>(
  () => displayedSnippetRecord.value,
)

const selectedSnippets = computed(() => {
  const source = isSearch.value ? snippetsBySearch.value : snippets.value
  if (!source?.length || !selectedSnippetIds.value.length) {
    return []
  }

  const targetIds = new Set(selectedSnippetIds.value)
  return source.filter(s => targetIds.has(s.id))
})

function isSameSnippetTags(
  a: SnippetItemResponse['tags'] | undefined,
  b: SnippetItemResponse['tags'] | undefined,
): boolean {
  const listA = Array.isArray(a) ? a : []
  const listB = Array.isArray(b) ? b : []
  if (listA.length !== listB.length)
    return false
  for (let i = 0; i < listA.length; i += 1) {
    if (listA[i]?.id !== listB[i]?.id || listA[i]?.name !== listB[i]?.name)
      return false
  }
  return true
}

function isSameSnippetFullRecord(
  a: SnippetItemResponse,
  b: SnippetItemResponse,
): boolean {
  const aContents = Array.isArray(a.contents) ? a.contents : []
  const bContents = Array.isArray(b.contents) ? b.contents : []
  if (
    a.id !== b.id
    || a.name !== b.name
    || a.description !== b.description
    || (a.folder?.id ?? null) !== (b.folder?.id ?? null)
    || (a.folder?.name ?? null) !== (b.folder?.name ?? null)
    || a.isFavorites !== b.isFavorites
    || a.isDeleted !== b.isDeleted
    || Boolean(a.pendingCloudDownload) !== Boolean(b.pendingCloudDownload)
    || !isSameSnippetTags(a.tags, b.tags)
    || aContents.length !== bContents.length
  ) {
    return false
  }
  for (let i = 0; i < aContents.length; i += 1) {
    const ac = aContents[i]
    const bc = bContents[i]
    if (
      ac.id !== bc.id
      || ac.label !== bc.label
      || ac.language !== bc.language
      || ac.value !== bc.value
    ) {
      return false
    }
  }
  return true
}

async function refreshSelectedSnippet(
  canApply?: () => boolean,
): Promise<boolean | undefined> {
  const snippetId = state.snippetId
  const requestToken = ++selectedSnippetRequestToken
  const requestOrderRevision = contentOrderRevision
  const requestSaveRevision
    = snippetId !== undefined ? getSnippetSaveRevision(snippetId) : 0

  if (snippetId === undefined) {
    selectedSnippetRecord.value = undefined
    displayedSnippetRecord.value = undefined
    displayedSnippetContent.value = undefined
    selectedSnippetRecordStatus.value = 'idle'
    return
  }

  if (
    !canApply
    || selectedSnippetRecord.value?.id !== snippetId
    || selectedSnippetRecordStatus.value !== 'ready'
  ) {
    selectedSnippetRecordStatus.value = 'loading'
  }

  const finishBenchmark = benchmarkStart('code', 'open')
  try {
    const { data } = await api.snippets.getSnippetsById(String(snippetId))

    if (
      requestToken === selectedSnippetRequestToken
      && state.snippetId === snippetId
      && data.id === snippetId
    ) {
      if (canApply && !canApply()) {
        selectedSnippetRecordStatus.value = 'ready'
        finishBenchmark('superseded')
        return false
      }
      // A GET started before a successful reorder or save may still contain stale data.
      if (
        requestOrderRevision !== contentOrderRevision
        || requestSaveRevision !== getSnippetSaveRevision(snippetId)
      ) {
        finishBenchmark('superseded')
        return refreshSelectedSnippet(canApply)
      }
      if (
        canApply
        && selectedSnippetRecord.value
        && isSameSnippetFullRecord(selectedSnippetRecord.value, data)
      ) {
        selectedSnippetRecord.value.updatedAt = data.updatedAt
        if (
          displayedSnippetRecord.value
          && displayedSnippetRecord.value !== selectedSnippetRecord.value
          && displayedSnippetRecord.value.id === data.id
        ) {
          displayedSnippetRecord.value.updatedAt = data.updatedAt
        }
        selectedSnippetRecordStatus.value = 'ready'
        finishBenchmark()
        return true
      }
      const maxContentIndex = Math.max(0, data.contents.length - 1)
      const currentContentId
        = selectedSnippetRecord.value?.id === snippetId
          ? selectedSnippetRecord.value.contents[state.snippetContentIndex || 0]
            ?.id
          : undefined
      const currentContentIndex = data.contents.findIndex(
        content => content.id === currentContentId,
      )
      const contentIndex
        = currentContentIndex >= 0
          ? currentContentIndex
          : Math.min(
              Math.max(0, state.snippetContentIndex || 0),
              maxContentIndex,
            )
      state.snippetContentIndex = contentIndex
      selectedSnippetRecord.value = data
      displayedSnippetRecord.value = data
      displayedSnippetContent.value = data.contents[contentIndex]
      selectedSnippetRecordStatus.value = 'ready'
      finishBenchmark()
      return true
    }
    else {
      finishBenchmark('superseded')
    }
  }
  catch (error) {
    finishBenchmark('error')
    if (
      requestToken === selectedSnippetRequestToken
      && state.snippetId === snippetId
    ) {
      selectedSnippetRecordStatus.value = 'error'
    }
    console.error(error)
  }
}

function retrySelectedSnippet() {
  return refreshSelectedSnippet()
}

watch(
  () => state.snippetId,
  () => {
    void refreshSelectedSnippet()
  },
  { flush: 'sync' },
)

watch(
  () => state.snippetContentIndex,
  (index) => {
    const record = displayedSnippetRecord.value
    if (
      selectedSnippetRecordStatus.value === 'ready'
      && record
      && record.id === state.snippetId
    ) {
      displayedSnippetContent.value = record.contents[index || 0]
    }
  },
  { flush: 'sync' },
)

function getActionTargetIds(fallbackSnippetId?: number) {
  if (fallbackSnippetId !== undefined && selectedSnippetIds.value.length > 1) {
    return [...selectedSnippetIds.value]
  }

  if (fallbackSnippetId !== undefined) {
    return [fallbackSnippetId]
  }

  if (selectedSnippetIds.value.length) {
    return [...selectedSnippetIds.value]
  }

  return state.snippetId !== undefined ? [state.snippetId] : []
}

function getActionTargetSnippets(
  targetIds: number[],
  fallbackSnippet?: SnippetsResponse[0],
) {
  const source = displayedSnippets.value || []
  const targetIdSet = new Set(targetIds)
  const targetSnippets = source.filter(snippet =>
    targetIdSet.has(snippet.id),
  )

  if (
    fallbackSnippet
    && targetIds.includes(fallbackSnippet.id)
    && !targetSnippets.some(snippet => snippet.id === fallbackSnippet.id)
  ) {
    targetSnippets.push(fallbackSnippet)
  }

  return targetSnippets
}

const queryByLibraryOrFolderOrSearch = computed(() => {
  const query: SnippetsQuery = {}

  if (isSearch.value && searchQuery.value) {
    query.search = searchQuery.value
  }

  if (state.tagId) {
    query.tagId = state.tagId
    return query
  }

  if (state.folderId) {
    query.folderId = state.folderId
  }
  else if (state.libraryFilter === LibraryFilter.Favorites) {
    query.isFavorites = 1
  }
  else if (state.libraryFilter === LibraryFilter.Trash) {
    query.isDeleted = 1
  }
  else if (state.libraryFilter === LibraryFilter.All) {
    query.isDeleted = 0
  }
  else if (state.libraryFilter === LibraryFilter.Inbox) {
    query.isInbox = 1
  }

  return query
})

const isEmpty = computed(() => {
  if (isSearch.value) {
    return snippetsBySearch.value?.length === 0
  }

  return snippets.value?.length === 0
})

const isAvailableToCodePreview = computed(() => {
  const langAvailable = ['html', 'css', 'javascript']
  return langAvailable.includes(displayedSnippetContent.value?.language || '')
})

async function getSnippets(query?: SnippetsQuery) {
  // Защита от гонки ответов: применяется только самый свежий запрос.
  const requestToken = ++snippetsRequestToken
  const forSearch = isSearch.value
  const resolvedQuery = {
    ...(query || queryByLibraryOrFolderOrSearch.value),
    ...getContentSortQuery('code'),
  }

  const finishBenchmark = benchmarkStart('code', 'list', resolvedQuery.search)
  try {
    const { data } = await api.snippets.getSnippets(resolvedQuery)

    if (requestToken !== snippetsRequestToken) {
      finishBenchmark('superseded')
      return false
    }

    if (forSearch) {
      snippetsBySearch.value = data
    }
    else {
      snippets.value = data
    }
    finishBenchmark()
    return true
  }
  catch (error) {
    finishBenchmark('error')
    throw error
  }
}

async function createSnippet(payload?: CreateSnippetPayload) {
  try {
    const targetFolderId = state.folderId || null
    const folder = getFolderByIdFromTree(folders.value, targetFolderId)
    const existingNames = await getSnippetNamesForCreate(targetFolderId)
    const requestedName = payload?.name?.trim()
    const hasRequestedName = existingNames.some(
      name => name.trim().toLowerCase() === requestedName?.toLowerCase(),
    )
    const nextSnippetName
      = requestedName && !hasRequestedName
        ? requestedName
        : getNextIndexedName(
            requestedName || i18n.t('snippet.untitled'),
            existingNames,
          )

    markPersistedStorageMutation()
    const { data } = await api.snippets.postSnippets({
      name: nextSnippetName,
      folderId: targetFolderId,
    })

    await api.snippets.postSnippetsByIdContents(String(data.id), {
      label: `${i18n.t('common.fragment')} 1`,
      value: '',
      language: folder?.defaultLanguage || 'plain_text',
    })

    useDonations().incrementCreated('code')

    if (
      state.libraryFilter === LibraryFilter.Trash
      || state.libraryFilter === LibraryFilter.Favorites
    ) {
      state.libraryFilter = LibraryFilter.All
    }

    await getSnippets(queryByLibraryOrFolderOrSearch.value)

    return Number(data.id)
  }
  catch (error) {
    console.error(error)
  }
}

async function createSnippetAndSelect(payload?: CreateSnippetPayload) {
  const id = await createSnippet(payload)

  if (id) {
    selectSnippet(id)
  }
  else {
    selectFirstSnippet()
  }

  await focusSnippetNameInput()
}

async function duplicateSnippet(snippetId: number) {
  try {
    // Список не содержит тел фрагментов — источник копии загружается по id.
    const { data: snippet } = await api.snippets.getSnippetsById(
      String(snippetId),
    )

    const { data } = await api.snippets.postSnippets({
      name: `${snippet.name} - copy`,
      folderId: snippet.folder?.id || null,
    })

    for (const content of snippet.contents) {
      await api.snippets.postSnippetsByIdContents(String(data.id), {
        label: content.label,
        value: content.value,
        language: content.language,
      })
    }

    for (const tag of snippet.tags) {
      await api.snippets.postSnippetsByIdTagsByTagId(
        String(data.id),
        String(tag.id),
      )
    }

    await getSnippets(queryByLibraryOrFolderOrSearch.value)
  }
  catch (error) {
    console.error(error)
  }
}

async function createSnippetContent(snippetId: number) {
  const lastContentIndex = selectedSnippet.value?.contents.length || 0
  const folder = getFolderByIdFromTree(
    folders.value,
    selectedSnippet.value?.folder?.id || null,
  )

  try {
    await api.snippets.postSnippetsByIdContents(String(snippetId), {
      label: `${i18n.t('common.fragment')} ${lastContentIndex + 1}`,
      value: '',
      language: folder?.defaultLanguage || 'plain_text',
    })
    bumpSnippetSaveRevision(snippetId)

    // Состав списка не меняется — достаточно обновить выбранную запись.
    await refreshSelectedSnippet()

    return lastContentIndex
  }
  catch (error) {
    console.error(error)
  }
}

async function addFragment() {
  if (!selectedSnippet.value) {
    return
  }

  const snippetId = selectedSnippet.value.id
  const index = await createSnippetContent(snippetId)

  if (
    index !== undefined
    && selectedSnippetRecordStatus.value === 'ready'
    && state.snippetId === snippetId
    && selectedSnippet.value?.id === snippetId
  ) {
    state.snippetContentIndex = index
  }
}

// Поля, влияющие на состав текущего списка: после их изменения нужен refetch.
function isSnippetListMembershipAffecting(data: SnippetsUpdate) {
  return (
    data.folderId !== undefined
    || data.isDeleted !== undefined
    || data.isFavorites !== undefined
  )
}

function patchSnippetInCollections(snippetId: number, data: SnippetsUpdate) {
  const now = Date.now()

  function apply(collection?: SnippetsResponse) {
    if (!collection) {
      return collection
    }

    const index = collection.findIndex(s => s.id === snippetId)
    if (index === -1) {
      return collection
    }

    const next = [...collection]
    next[index] = {
      ...next[index],
      ...(data.name !== undefined ? { name: data.name } : {}),
      ...(data.description !== undefined
        ? { description: data.description }
        : {}),
      updatedAt: now,
    }
    return next
  }

  snippets.value = apply(snippets.value)
  snippetsBySearch.value = apply(snippetsBySearch.value)

  const record = selectedSnippetRecord.value
  if (record?.id === snippetId) {
    const updatedRecord = {
      ...record,
      ...(data.name !== undefined ? { name: data.name } : {}),
      ...(data.description !== undefined
        ? { description: data.description }
        : {}),
      updatedAt: now,
    }
    selectedSnippetRecord.value = updatedRecord
    if (displayedSnippetRecord.value?.id === snippetId) {
      displayedSnippetRecord.value = updatedRecord
      displayedSnippetContent.value
        = updatedRecord.contents[state.snippetContentIndex || 0]
    }
  }
}

async function updateSnippet(snippetId: number, data: SnippetsUpdate) {
  markPersistedStorageMutation()
  await api.snippets.patchSnippetsById(String(snippetId), data)
  bumpSnippetSaveRevision(snippetId)

  if (isSnippetListMembershipAffecting(data)) {
    await getSnippets(queryByLibraryOrFolderOrSearch.value)
    await refreshSelectedSnippet()
    return
  }

  // Полную запись обновляем без loading, чтобы не сбрасывать фокус редактора.
  patchSnippetInCollections(snippetId, data)
  // Название/описание влияют на поиск, а сохранение — на порядок updatedAt.
  await getSnippets()
}

async function updateSnippets(snippetIds: number[], data: SnippetsUpdate[]) {
  markPersistedStorageMutation()
  // Ошибка одного элемента (например 503 на pending-записи) не прерывает
  // batch: остальные применяются, список обновляется в любом случае, о
  // пропуске сообщает общий 503-тост API-клиента.
  const results = await Promise.allSettled(
    snippetIds.map((snippetId, index) =>
      api.snippets.patchSnippetsById(String(snippetId), data[index]),
    ),
  )
  results.forEach((result, index) => {
    if (result.status === 'fulfilled') {
      bumpSnippetSaveRevision(snippetIds[index])
      return
    }
    console.error(result.reason)
  })
  await getSnippets(queryByLibraryOrFolderOrSearch.value)
  await refreshSelectedSnippet()
}

async function reorderSnippetContents(snippetId: number, contentIds: number[]) {
  const record = selectedSnippetRecord.value
  if (
    pendingContentReorders.has(snippetId)
    || selectedSnippetRecordStatus.value !== 'ready'
    || state.snippetId !== snippetId
    || record?.id !== snippetId
    || displayedSnippetRecord.value?.id !== snippetId
    || record.pendingCloudDownload
    || contentIds.length !== record.contents.length
    || new Set(contentIds).size !== contentIds.length
    || contentIds.some(
      id => !record.contents.some(content => content.id === id),
    )
    || contentIds.every((id, index) => record.contents[index].id === id)
  ) {
    return
  }

  pendingContentReorders.add(snippetId)
  try {
    markPersistedStorageMutation()
    await api.snippets.patchSnippetsByIdContentsOrder(String(snippetId), {
      contentIds,
    })
    contentOrderRevision++

    // Use current records: text edits and navigation can occur during the request.
    function reorder<T extends SnippetView>(snippet: T): T {
      if (
        snippet.id !== snippetId
        || snippet.contents.length !== contentIds.length
        || snippet.contents.some(content => !contentIds.includes(content.id))
      ) {
        return snippet
      }
      const byId = new Map(
        snippet.contents.map(content => [content.id, content]),
      )
      return { ...snippet, contents: contentIds.map(id => byId.get(id)!) }
    }

    const current = selectedSnippetRecord.value
    const displayed = displayedSnippetRecord.value
    const activeId = displayedSnippetContent.value?.id
    const next = current ? reorder(current) : undefined
    const nextDisplayed = displayed ? reorder(displayed) : undefined
    const snapshot = stateSnapshots.beforeSearch
    const snapshotRecord = [
      current,
      displayed,
      ...(snippets.value || []),
      ...(snippetsBySearch.value || []),
    ].find(snippet => snippet?.id === snippetId)
    if (
      snapshot.snippetId === snippetId
      && snapshotRecord
      && reorder(snapshotRecord) !== snapshotRecord
    ) {
      const snapshotContentId
        = snapshotRecord.contents[snapshot.snippetContentIndex || 0]?.id
      const index = contentIds.indexOf(snapshotContentId!)
      if (index >= 0) {
        snapshot.snippetContentIndex = index
      }
    }

    selectedSnippetRecord.value = next
    displayedSnippetRecord.value = nextDisplayed
    if (
      state.snippetId === snippetId
      && next?.id === snippetId
      && nextDisplayed?.id === snippetId
      && next !== current
      && nextDisplayed !== displayed
      && activeId !== undefined
    ) {
      const index = contentIds.indexOf(activeId)
      if (index >= 0) {
        state.snippetContentIndex = index
      }
    }
    snippets.value = snippets.value?.map(reorder)
    snippetsBySearch.value = snippetsBySearch.value?.map(reorder)
  }
  catch (error) {
    console.error(error)
    // The API transport already reports unavailable cloud content.
    if (!(error instanceof HTTPError && error.response.status === 503)) {
      useSonner().sonner({
        type: 'error',
        message: i18n.t('messages:error.fragmentOrderFailed'),
      })
    }
  }
  finally {
    pendingContentReorders.delete(snippetId)
  }
}

async function updateSnippetContent(
  snippetId: number,
  contentId: number,
  data: SnippetContentsUpdate,
) {
  markPersistedStorageMutation()
  await api.snippets.patchSnippetsByIdContentsByContentId(
    String(snippetId),
    String(contentId),
    data,
  )
  bumpSnippetSaveRevision(snippetId)

  // Тел фрагментов в списке нет — обновляется только выбранная запись,
  // без перезагрузки списка на каждое сохранение при наборе текста.
  const record = selectedSnippetRecord.value
  if (record?.id === snippetId) {
    const updatedRecord = {
      ...record,
      contents: record.contents.map(content =>
        content.id === contentId ? { ...content, ...data } : content,
      ),
      updatedAt: Date.now(),
    }
    selectedSnippetRecord.value = updatedRecord
    if (displayedSnippetRecord.value?.id === snippetId) {
      displayedSnippetRecord.value = updatedRecord
      displayedSnippetContent.value
        = updatedRecord.contents[state.snippetContentIndex || 0]
    }
  }
}

async function deleteSnippet(snippetId: number) {
  markPersistedStorageMutation()
  await api.snippets.deleteSnippetsById(String(snippetId))
  await getSnippets(queryByLibraryOrFolderOrSearch.value)
}

async function deleteSnippets(snippetIds: number[]) {
  markPersistedStorageMutation()
  // Ошибка одного элемента не прерывает batch: остальные применяются,
  // список обновляется в любом случае.
  const results = await Promise.allSettled(
    snippetIds.map(snippetId =>
      api.snippets.deleteSnippetsById(String(snippetId)),
    ),
  )
  results.forEach((result) => {
    if (result.status === 'rejected') {
      console.error(result.reason)
    }
  })
  await getSnippets(queryByLibraryOrFolderOrSearch.value)
}

async function deleteSelectedSnippets(fallbackSnippet?: SnippetsResponse[0]) {
  const { confirm } = useDialog()
  const targetIds = getActionTargetIds(fallbackSnippet?.id)

  if (!targetIds.length) {
    return
  }

  const targetSnippets = getActionTargetSnippets(targetIds, fallbackSnippet)

  if (targetIds.length > 1) {
    const isAllSoftDeleted
      = targetSnippets.length === targetIds.length
        && targetSnippets.every(snippet => snippet.isDeleted)

    if (isAllSoftDeleted) {
      const isConfirmed = await confirm({
        title: i18n.t('messages:confirm.deleteConfirmMultipleSnippets', {
          count: targetIds.length,
        }),
        content: i18n.t('messages:warning.noUndo'),
      })

      if (isConfirmed) {
        await deleteSnippets(targetIds)
        selectFirstSnippet()
      }
    }
    else {
      const snippetsData = targetIds.map(() => ({
        folderId: null,
        isDeleted: 1,
      }))

      await updateSnippets(targetIds, snippetsData)
      selectFirstSnippet()
    }

    return
  }

  const targetSnippet = targetSnippets[0]

  if (!targetSnippet) {
    return
  }

  if (!targetSnippet.isDeleted) {
    await updateSnippet(targetSnippet.id, {
      folderId: null,
      isDeleted: 1,
    })

    if (state.snippetId === targetSnippet.id) {
      selectFirstSnippet()
    }

    return
  }

  const isConfirmed = await confirm({
    title: i18n.t('messages:confirm.deletePermanently', {
      name: targetSnippet.name,
    }),
    content: i18n.t('messages:warning.noUndo'),
  })

  if (!isConfirmed) {
    return
  }

  const wasSelected = state.snippetId === targetSnippet.id

  await deleteSnippet(targetSnippet.id)

  if (wasSelected) {
    selectFirstSnippet()
  }
}

async function deleteSnippetContent(snippetId: number, contentId: number) {
  try {
    await api.snippets.deleteSnippetsByIdContentsByContentId(
      String(snippetId),
      String(contentId),
    )
    bumpSnippetSaveRevision(snippetId)

    // Состав списка не меняется — достаточно обновить выбранную запись.
    await refreshSelectedSnippet()
  }
  catch (error) {
    console.error(error)
  }
}

async function addTagToSnippet(tagId: number, snippetId: number) {
  try {
    await api.snippets.postSnippetsByIdTagsByTagId(
      String(snippetId),
      String(tagId),
    )
    bumpSnippetSaveRevision(snippetId)
    await getSnippets(queryByLibraryOrFolderOrSearch.value)
    await refreshSelectedSnippet()
  }
  catch (error) {
    console.error(error)
  }
}

async function deleteTagFromSnippet(tagId: number, snippetId: number) {
  try {
    await api.snippets.deleteSnippetsByIdTagsByTagId(
      String(snippetId),
      String(tagId),
    )
    bumpSnippetSaveRevision(snippetId)
    await getSnippets(queryByLibraryOrFolderOrSearch.value)
    await refreshSelectedSnippet()
  }
  catch (error) {
    console.error(error)
  }
}

async function emptyTrash() {
  const { confirm } = useDialog()

  const isConfirmed = await confirm({
    title: i18n.t('messages:confirm.emptyTrash'),
    content: i18n.t('messages:warning.noUndo'),
  })

  if (isConfirmed) {
    await api.snippets.deleteSnippetsTrash()
    await getSnippets(queryByLibraryOrFolderOrSearch.value)
  }
}

function selectSnippet(snippetId: number, withShift = false) {
  if (!withShift) {
    selectedSnippetIds.value = [snippetId]
    state.snippetId = snippetId
    state.snippetContentIndex = 0
    return
  }

  if (state.snippetId !== undefined) {
    const source = isSearch.value ? snippetsBySearch.value : snippets.value

    if (source?.length) {
      const orderedIds = source.map(snippet => snippet.id)
      const rangeSelection = getContiguousSelection(
        orderedIds,
        state.snippetId,
        snippetId,
      )

      if (rangeSelection.length) {
        selectedSnippetIds.value = rangeSelection
        lastSelectedSnippetId.value = snippetId
        state.snippetContentIndex = 0
      }
    }
  }
  else {
    selectedSnippetIds.value = [snippetId]
    lastSelectedSnippetId.value = snippetId
    state.snippetId = snippetId
    state.snippetContentIndex = 0
  }
}

function selectFirstSnippet() {
  let firstSnippet: SnippetsResponse[0] | undefined

  if (isSearch.value) {
    firstSnippet = snippetsBySearch.value?.[0]
  }
  else {
    firstSnippet = snippets.value?.[0]
  }

  if (firstSnippet) {
    state.snippetId = firstSnippet.id
    selectedSnippetIds.value = [firstSnippet.id]
    lastSelectedSnippetId.value = firstSnippet.id
  }
  else {
    state.snippetId = undefined
    selectedSnippetIds.value = []
    lastSelectedSnippetId.value = undefined
  }
}

function clearSnippets() {
  snippets.value = []
  snippetsBySearch.value = []
}

function clearSnippetsState() {
  clearSnippets()
  selectedSnippetIds.value = []
  selectedSnippetRecord.value = undefined
  displayedSnippetRecord.value = undefined
  displayedSnippetContent.value = undefined
  selectedSnippetRecordStatus.value = 'idle'
  state.snippetId = undefined
  state.snippetContentIndex = 0
}

async function search(current: () => boolean = () => true) {
  if (searchQuery.value) {
    if (!isSearch.value) {
      saveStateSnapshot('beforeSearch')
      state.snippetContentIndex = 0
    }

    isSearch.value = true
    isRestoreStateBlocked.value = false

    if (!(await getSnippets()) || !current())
      return false
    await selectFirstSnippet()
    searchSelectedIndex.value = 0
    nextTick(() => scrollToSnippetIndex(0))
  }
  else {
    isSearch.value = false
  }
  return true
}

async function selectSearchSnippet(index: number) {
  if (
    !displayedSnippets.value
    || index < 0
    || index >= displayedSnippets.value.length
  ) {
    return
  }

  const snippet = displayedSnippets.value[index]
  searchSelectedIndex.value = index
  const { useNavigationHistory } = await import(
    '@/composables/useNavigationHistory'
  )
  await useNavigationHistory().recordNavigation(() =>
    selectSnippet(snippet.id),
  )
  nextTick(() => scrollToSnippetIndex(index))
}

function clearSearch(restoreState = false) {
  if (restoreState && !isRestoreStateBlocked.value) {
    restoreStateSnapshot('beforeSearch')
  }

  searchQuery.value = ''
  isSearch.value = false
  searchSelectedIndex.value = -1
}

function resetSnippetSearchState() {
  clearSearch()
  snippetsBySearch.value = undefined
  stateSnapshots.beforeSearch = {}
  isRestoreStateBlocked.value = false
}

export function useSnippets() {
  return {
    addTagToSnippet,
    clearSearch,
    clearSnippets,
    clearSnippetsState,
    createSnippet,
    createSnippetContent,
    deleteSnippet,
    deleteSnippetContent,
    deleteSnippets,
    deleteSelectedSnippets,
    deleteTagFromSnippet,
    displayedSnippet,
    displayedSnippetContent,
    displayedSnippetRecord,
    displayedSnippets,
    duplicateSnippet,
    emptyTrash,
    getSnippets,
    isEmpty,
    isRestoreStateBlocked,
    isSearch,
    lastSelectedSnippetId,
    addFragment,
    createSnippetAndSelect,
    refreshSelectedSnippet,
    retrySelectedSnippet,
    resetSnippetSearchState,
    search,
    searchQuery,
    searchSelectedIndex,
    selectedSnippet,
    selectedSnippetContent,
    selectedSnippetIds,
    selectedSnippetRecordStatus,
    selectedSnippets,
    selectFirstSnippet,
    selectSearchSnippet,
    selectSnippet,
    updateSnippet,
    updateSnippetContent,
    reorderSnippetContents,
    pendingContentReorders,
    updateSnippets,
    isAvailableToCodePreview,
  }
}
