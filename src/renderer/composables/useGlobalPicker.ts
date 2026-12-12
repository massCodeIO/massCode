import type {
  GlobalPickerActionMode,
  GlobalPickerExecutePayload,
  GlobalPickerExecuteResult,
  GlobalPickerFolderItem,
  GlobalPickerNavigatePayload,
  GlobalPickerSearchPayload,
  GlobalPickerSearchResponse,
  GlobalPickerSnippetDetail,
  GlobalPickerSnippetItem,
  GlobalPickerStatus,
} from '~/shared/globalPicker'
import {
  acceptsPaletteResponse,
  type AppliedPaletteResponse,
  FULL_DELAY_MS,
  mergeMeaningResults,
  shouldRunFullPhase,
  WORDS_DEBOUNCE_MS,
} from '@/composables/command-palette/paletteSearch'
import { ipc } from '@/electron'

export interface GlobalPickerDeps {
  getStatus: () => Promise<GlobalPickerStatus>
  search: (
    payload: GlobalPickerSearchPayload,
  ) => Promise<GlobalPickerSearchResponse>
  getSnippet: (snippetId: number) => Promise<GlobalPickerSnippetDetail | null>
  execute: (
    payload: GlobalPickerExecutePayload,
  ) => Promise<GlobalPickerExecuteResult>
  hide: () => Promise<void>
  openInApp: (payload: GlobalPickerNavigatePayload) => Promise<boolean>
}

const COPY_FEEDBACK_MS = 140
const DETAIL_SPINNER_DELAY_MS = 120

function createDefaultDeps(): GlobalPickerDeps {
  return {
    getStatus: () =>
      ipc.invoke('system:global-picker:status', null) as Promise<GlobalPickerStatus>,
    search: payload =>
      ipc.invoke(
        'system:global-picker:search',
        payload,
      ) as Promise<GlobalPickerSearchResponse>,
    getSnippet: snippetId =>
      ipc.invoke(
        'system:global-picker:get-snippet',
        snippetId,
      ) as Promise<GlobalPickerSnippetDetail | null>,
    execute: payload =>
      ipc.invoke(
        'system:global-picker:execute',
        payload,
      ) as Promise<GlobalPickerExecuteResult>,
    hide: () =>
      ipc.invoke('system:global-picker:hide', null) as Promise<void>,
    openInApp: payload =>
      ipc.invoke(
        'system:global-picker:open-in-app',
        payload,
      ) as Promise<boolean>,
  }
}

export function useGlobalPicker(customDeps?: Partial<GlobalPickerDeps>) {
  const deps: GlobalPickerDeps = {
    ...createDefaultDeps(),
    ...customDeps,
  }

  const query = ref('')
  const selectedFolderId = ref<number | undefined>(undefined)
  const folders = ref<GlobalPickerFolderItem[]>([])
  const results = ref<GlobalPickerSnippetItem[]>([])
  const strongCount = ref(0)
  const activeIndex = ref(0)
  const activeSnippetDetail = ref<GlobalPickerSnippetDetail | null>(null)
  const activeContentIndex = ref(0)
  const isSearching = ref(false)
  const isSemanticSearching = ref(false)
  const isLoadingDetail = ref(false)
  const showLoadingSpinner = ref(false)
  const isExecuting = ref(false)
  const actionMode = ref<GlobalPickerActionMode>('copy')
  const copiedFeedback = ref(false)

  const detailCache = new Map<number, GlobalPickerSnippetDetail>()
  const inflightDetails = new Map<number, Promise<GlobalPickerSnippetDetail | null>>()
  let searchGeneration = 0
  let detailGeneration = 0
  let appliedResponse: AppliedPaletteResponse | undefined
  let wordsTimer: ReturnType<typeof setTimeout> | null = null
  let fullTimer: ReturnType<typeof setTimeout> | null = null
  let feedbackTimer: ReturnType<typeof setTimeout> | null = null
  let spinnerTimer: ReturnType<typeof setTimeout> | null = null

  const activeSnippet = computed(
    () => results.value[activeIndex.value] ?? null,
  )

  const activeContentsMeta = computed(
    () => activeSnippet.value?.contents ?? [],
  )

  const activeFragment = computed(() => {
    const detail = activeSnippetDetail.value
    if (detail && detail.id === activeSnippet.value?.id) {
      return detail.contents[activeContentIndex.value] ?? detail.contents[0] ?? null
    }
    return null
  })

  const hasQuery = computed(() => Boolean(query.value.trim()))

  const frequentCount = computed(() => {
    if (hasQuery.value)
      return 0
    let count = 0
    for (const item of results.value) {
      if (!item.isFrequent)
        break
      count += 1
    }
    return count
  })

  const hasWeakSection = computed(
    () =>
      hasQuery.value
      && strongCount.value > 0
      && strongCount.value < results.value.length,
  )

  function clearTimers() {
    if (wordsTimer) {
      clearTimeout(wordsTimer)
      wordsTimer = null
    }
    if (fullTimer) {
      clearTimeout(fullTimer)
      fullTimer = null
    }
  }

  function clearFeedbackTimer() {
    if (feedbackTimer) {
      clearTimeout(feedbackTimer)
      feedbackTimer = null
    }
  }

  function clearSpinnerTimer() {
    if (spinnerTimer) {
      clearTimeout(spinnerTimer)
      spinnerTimer = null
    }
  }

  function resolvePreferredContentIndex(
    snippetId: number,
    detail: GlobalPickerSnippetDetail | null,
  ): number {
    const listItem = results.value.find(item => item.id === snippetId)
    const preferredIndex
      = detail && listItem?.lastContentId !== undefined
        ? detail.contents.findIndex(c => c.id === listItem.lastContentId)
        : -1
    return preferredIndex >= 0 ? preferredIndex : 0
  }

  function fetchSnippetCached(
    snippetId: number,
  ): Promise<GlobalPickerSnippetDetail | null> {
    if (detailCache.has(snippetId))
      return Promise.resolve(detailCache.get(snippetId)!)

    const inflight = inflightDetails.get(snippetId)
    if (inflight)
      return inflight

    const promise = deps
      .getSnippet(snippetId)
      .then((detail) => {
        if (detail)
          detailCache.set(snippetId, detail)
        return detail
      })
      .finally(() => {
        inflightDetails.delete(snippetId)
      })
    inflightDetails.set(snippetId, promise)
    return promise
  }

  function prefetchSnippet(snippetId: number | undefined) {
    if (!snippetId || detailCache.has(snippetId) || inflightDetails.has(snippetId))
      return
    void fetchSnippetCached(snippetId).catch(() => {})
  }

  function prefetchNeighbors() {
    prefetchSnippet(results.value[activeIndex.value + 1]?.id)
    prefetchSnippet(results.value[activeIndex.value - 1]?.id)
  }

  async function loadDetail(snippetId: number | undefined) {
    const generation = ++detailGeneration
    clearSpinnerTimer()
    showLoadingSpinner.value = false

    if (!snippetId) {
      activeSnippetDetail.value = null
      activeContentIndex.value = 0
      isLoadingDetail.value = false
      return
    }

    const cached = detailCache.get(snippetId)
    if (cached) {
      activeSnippetDetail.value = cached
      activeContentIndex.value = resolvePreferredContentIndex(snippetId, cached)
      isLoadingDetail.value = false
      prefetchNeighbors()
      return
    }

    isLoadingDetail.value = true
    spinnerTimer = setTimeout(() => {
      spinnerTimer = null
      if (generation === detailGeneration) {
        showLoadingSpinner.value = true
      }
    }, DETAIL_SPINNER_DELAY_MS)

    try {
      const detail = await fetchSnippetCached(snippetId)
      if (generation !== detailGeneration)
        return
      activeSnippetDetail.value = detail
      activeContentIndex.value = resolvePreferredContentIndex(snippetId, detail)
      prefetchNeighbors()
    }
    catch {
      if (generation === detailGeneration) {
        activeSnippetDetail.value = null
        activeContentIndex.value = 0
      }
    }
    finally {
      if (generation === detailGeneration) {
        clearSpinnerTimer()
        showLoadingSpinner.value = false
        isLoadingDetail.value = false
      }
    }
  }

  function selectSnippet(index: number) {
    if (!results.value.length) {
      activeIndex.value = 0
      void loadDetail(undefined)
      return
    }
    const clamped = Math.max(0, Math.min(index, results.value.length - 1))
    if (clamped === activeIndex.value && activeSnippetDetail.value?.id === results.value[clamped]?.id)
      return
    activeIndex.value = clamped
    void loadDetail(results.value[clamped]?.id)
  }

  function moveSnippetSelection(delta: number) {
    if (!results.value.length)
      return
    const count = results.value.length
    const next = (activeIndex.value + delta + count) % count
    selectSnippet(next)
  }

  function selectFragment(index: number) {
    const count = activeContentsMeta.value.length
    if (!count)
      return
    activeContentIndex.value = Math.max(0, Math.min(index, count - 1))
  }

  function cycleFragment(delta: number) {
    const count = activeContentsMeta.value.length
    if (count <= 1)
      return
    activeContentIndex.value = (activeContentIndex.value + delta + count) % count
  }

  async function runSearchNow() {
    clearTimers()
    const generation = ++searchGeneration
    appliedResponse = undefined
    const trimmed = query.value.trim()
    const folderId = selectedFolderId.value

    isSearching.value = true
    isSemanticSearching.value = false

    try {
      const wordsRes = await deps.search({
        query: trimmed,
        mode: 'words',
        ...(folderId !== undefined ? { folderId } : {}),
      })

      if (!acceptsPaletteResponse(generation, appliedResponse, { generation, phase: 'words' }))
        return

      appliedResponse = { generation, phase: 'words' }
      folders.value = wordsRes.folders
      if (
        folderId !== undefined
        && !wordsRes.folders.some(folder => folder.id === folderId)
      ) {
        selectedFolderId.value = undefined
        isSearching.value = false
        await runSearchNow()
        return
      }
      results.value = wordsRes.items
      strongCount.value = wordsRes.strongCount
      activeIndex.value = 0
      void loadDetail(wordsRes.items[0]?.id)
      isSearching.value = false

      if (trimmed && shouldRunFullPhase(wordsRes.meaning, trimmed)) {
        const wordsStrong = wordsRes.items.slice(0, wordsRes.strongCount)
        fullTimer = setTimeout(async () => {
          fullTimer = null
          if (generation !== searchGeneration)
            return

          isSemanticSearching.value = true
          try {
            const fullRes = await deps.search({
              query: trimmed,
              mode: 'full',
              ...(folderId !== undefined ? { folderId } : {}),
            })

            if (
              !acceptsPaletteResponse(generation, appliedResponse, {
                generation,
                phase: 'full',
              })
            ) {
              return
            }

            appliedResponse = { generation, phase: 'full' }
            const merged = mergeMeaningResults({
              wordsStrong,
              full: fullRes.items,
              fullStrongCount: fullRes.strongCount,
              getKey: item => String(item.id),
            })
            const previousActiveId = activeSnippet.value?.id
            results.value = merged.items
            strongCount.value = merged.strongCount

            if (previousActiveId !== undefined) {
              const keptIndex = merged.items.findIndex(
                item => item.id === previousActiveId,
              )
              if (keptIndex >= 0) {
                activeIndex.value = keptIndex
              }
              else {
                activeIndex.value = 0
                void loadDetail(merged.items[0]?.id)
              }
            }
            else {
              activeIndex.value = 0
              void loadDetail(merged.items[0]?.id)
            }
          }
          finally {
            if (generation === searchGeneration) {
              isSemanticSearching.value = false
            }
          }
        }, FULL_DELAY_MS)
      }
    }
    catch {
      if (generation === searchGeneration) {
        isSearching.value = false
        isSemanticSearching.value = false
      }
    }
  }

  function scheduleSearch() {
    clearTimers()
    wordsTimer = setTimeout(() => {
      wordsTimer = null
      void runSearchNow()
    }, WORDS_DEBOUNCE_MS)
  }

  async function refreshOnShow() {
    clearTimers()
    clearFeedbackTimer()
    clearSpinnerTimer()
    detailCache.clear()
    inflightDetails.clear()
    showLoadingSpinner.value = false
    copiedFeedback.value = false
    query.value = ''
    try {
      const status = await deps.getStatus()
      actionMode.value = status.settings.actionMode
    }
    catch {
      // Используем текущее значение actionMode по умолчанию.
    }
    await runSearchNow()
  }

  async function execute(modeOverride?: GlobalPickerActionMode) {
    const snippet = activeSnippet.value
    if (!snippet || isExecuting.value)
      return

    const content
      = activeFragment.value
        ?? snippet.contents[activeContentIndex.value]
        ?? snippet.contents[0]
    if (!content)
      return

    const mode = modeOverride ?? actionMode.value
    isExecuting.value = true
    try {
      const result = await deps.execute({
        snippetId: snippet.id,
        contentId: content.id,
        mode,
        query: query.value,
      })

      if (result.outcome === 'copied') {
        copiedFeedback.value = true
        clearFeedbackTimer()
        feedbackTimer = setTimeout(() => {
          feedbackTimer = null
          copiedFeedback.value = false
          void deps.hide()
        }, COPY_FEEDBACK_MS)
      }
    }
    finally {
      isExecuting.value = false
    }
  }

  async function openInApp() {
    const snippet = activeSnippet.value
    if (!snippet)
      return

    await deps.openInApp({
      snippetId: snippet.id,
      contentIndex: activeContentIndex.value,
    })
  }

  async function hide() {
    clearTimers()
    clearFeedbackTimer()
    clearSpinnerTimer()
    showLoadingSpinner.value = false
    copiedFeedback.value = false
    await deps.hide()
  }

  function dispose() {
    clearTimers()
    clearFeedbackTimer()
    clearSpinnerTimer()
  }

  return {
    query,
    selectedFolderId,
    folders,
    results,
    strongCount,
    activeIndex,
    activeSnippet,
    activeSnippetDetail,
    activeContentsMeta,
    activeContentIndex,
    activeFragment,
    isSearching,
    isSemanticSearching,
    isLoadingDetail,
    showLoadingSpinner,
    isExecuting,
    actionMode,
    copiedFeedback,
    hasQuery,
    frequentCount,
    hasWeakSection,
    runSearchNow,
    scheduleSearch,
    refreshOnShow,
    selectSnippet,
    moveSnippetSelection,
    selectFragment,
    cycleFragment,
    execute,
    openInApp,
    hide,
    dispose,
  }
}
