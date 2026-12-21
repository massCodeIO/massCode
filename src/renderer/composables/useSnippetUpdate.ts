import type {
  SnippetContentsUpdate,
  SnippetsUpdate,
} from '../services/api/generated'
import { isRetriableSaveError } from '@/utils'
import { useSnippets } from './useSnippets'
import { markUserEdit } from './useStorageMutation'

interface UpdateQueueItem {
  snippetId: number
  data: SnippetsUpdate
}

interface UpdateContentQueueItem {
  snippetId: number
  contentId: number
  data: SnippetContentsUpdate
}

const UPDATE_DEBOUNCE_TIME = 500
const UPDATE_RETRY_TIME = 2000
// Backoff растёт экспоненциально до потолка: без него клиентская ошибка или
// лежащий API-сервер молотили бы PATCH каждые 2 секунды бесконечно.
const UPDATE_RETRY_MAX_TIME = 60_000

const { updateSnippetContent, updateSnippet } = useSnippets()

const updateQueue = ref<Map<string, UpdateQueueItem>>(new Map())
const updateContentQueue = ref<Map<string, UpdateContentQueueItem>>(new Map())
const metadataUpdateTimers = ref<Map<string, ReturnType<typeof setTimeout>>>(
  new Map(),
)
const contentUpdateTimers = ref<Map<string, ReturnType<typeof setTimeout>>>(
  new Map(),
)
const inFlightContentPatches = ref<Map<string, SnippetContentsUpdate>>(
  new Map(),
)
const inFlightMetadataUpdates = new Map<string, Promise<void>>()
const inFlightContentUpdates = new Map<string, Promise<void>>()
const retryAttemptsByKey = ref<Map<string, number>>(new Map())

function nextRetryDelay(key: string): number {
  const attempts = (retryAttemptsByKey.value.get(key) ?? 0) + 1
  retryAttemptsByKey.value.set(key, attempts)
  return Math.min(
    UPDATE_RETRY_TIME * 2 ** (attempts - 1),
    UPDATE_RETRY_MAX_TIME,
  )
}

// Дебаунс метаданных — по ключу сниппета: общий таймер терял бы обновление
// сниппета A, если в окне дебаунса тронули сниппет B (payload A остался бы
// в очереди навсегда).
function scheduleMetadataUpdate(
  snippetId: number,
  delayMs = UPDATE_DEBOUNCE_TIME,
) {
  const key = `${snippetId}`
  const pendingTimer = metadataUpdateTimers.value.get(key)
  if (pendingTimer) {
    clearTimeout(pendingTimer)
  }

  const timer = setTimeout(() => {
    metadataUpdateTimers.value.delete(key)
    void flushMetadataUpdate(key).catch(error => console.error(error))
  }, delayMs)

  metadataUpdateTimers.value.set(key, timer)
}

function flushMetadataUpdate(key: string): Promise<void> {
  const pending = inFlightMetadataUpdates.get(key)
  if (pending)
    return pending
  const update = updateQueue.value.get(key)
  if (!update)
    return Promise.resolve()

  const timer = metadataUpdateTimers.value.get(key)
  if (timer) {
    clearTimeout(timer)
    metadataUpdateTimers.value.delete(key)
  }
  updateQueue.value.delete(key)

  const saving = (async () => {
    let failed = false
    let shouldRetry = false
    try {
      await updateSnippet(update.snippetId, update.data)
      retryAttemptsByKey.value.delete(key)
    }
    catch (error) {
      failed = true
      shouldRetry = isRetriableSaveError(error)
      // Временный сбой возвращает payload в очередь и ретраит с backoff:
      // иначе правка метаданных молча гибла бы. Более свежий ввод приоритетнее.
      if (shouldRetry) {
        const queued = updateQueue.value.get(key)
        if (!queued) {
          updateQueue.value.set(key, update)
        }
        else {
          updateQueue.value.set(key, {
            ...queued,
            data: { ...update.data, ...queued.data },
          })
        }
      }
      throw error
    }
    finally {
      inFlightMetadataUpdates.delete(key)
      const queued = updateQueue.value.get(key)
      if (queued && (!failed || shouldRetry || queued !== update)) {
        scheduleMetadataUpdate(
          queued.snippetId,
          shouldRetry ? nextRetryDelay(key) : undefined,
        )
      }
    }
  })()
  inFlightMetadataUpdates.set(key, saving)
  return saving
}

function getContentUpdateKey(snippetId: number, contentId: number) {
  return `${snippetId}-${contentId}`
}

function flushContentUpdate(key: string): Promise<void> {
  const pending = inFlightContentUpdates.get(key)
  if (pending)
    return pending
  const update = updateContentQueue.value.get(key)
  if (!update)
    return Promise.resolve()

  updateContentQueue.value.delete(key)
  inFlightContentPatches.value.set(key, update.data)

  const saving = (async () => {
    let failed = false
    let shouldRetry = false
    try {
      await updateSnippetContent(
        update.snippetId,
        update.contentId,
        update.data,
      )
      retryAttemptsByKey.value.delete(key)
    }
    catch (error) {
      failed = true
      shouldRetry = isRetriableSaveError(error)
      const queued = updateContentQueue.value.get(key)
      // Свежий PATCH может менять другие поля. Сохраняем прежние поля,
      // отдавая приоритет более свежим значениям.
      if (!queued) {
        updateContentQueue.value.set(key, update)
      }
      else {
        updateContentQueue.value.set(key, {
          ...queued,
          data: { ...update.data, ...queued.data },
        })
      }
      throw error
    }
    finally {
      inFlightContentPatches.value.delete(key)
      inFlightContentUpdates.delete(key)
      const queued = updateContentQueue.value.get(key)
      if (queued && (!failed || shouldRetry || queued !== update)) {
        scheduleContentUpdate(
          key,
          shouldRetry ? nextRetryDelay(key) : undefined,
        )
      }
    }
  })()
  inFlightContentUpdates.set(key, saving)
  return saving
}

async function drainUpdateKey(
  key: string,
  timers: Map<string, ReturnType<typeof setTimeout>>,
  queue: Map<string, unknown>,
  inFlight: Map<string, Promise<void>>,
  flush: (targetKey: string) => Promise<void>,
) {
  do {
    const timer = timers.get(key)
    if (timer) {
      clearTimeout(timer)
      timers.delete(key)
    }
    await flush(key)
  } while (queue.has(key) || inFlight.has(key))
}

async function flushSnippetContent(snippetId: number, contentId: number) {
  const key = getContentUpdateKey(snippetId, contentId)
  await drainUpdateKey(
    key,
    contentUpdateTimers.value,
    updateContentQueue.value,
    inFlightContentUpdates,
    flushContentUpdate,
  )
}

async function flushPendingUpdates(): Promise<void> {
  const metadataKeys = new Set([
    ...updateQueue.value.keys(),
    ...metadataUpdateTimers.value.keys(),
    ...inFlightMetadataUpdates.keys(),
  ])
  const contentKeys = new Set([
    ...updateContentQueue.value.keys(),
    ...contentUpdateTimers.value.keys(),
    ...inFlightContentUpdates.keys(),
  ])

  const results = await Promise.allSettled([
    ...Array.from(metadataKeys, key =>
      drainUpdateKey(
        key,
        metadataUpdateTimers.value,
        updateQueue.value,
        inFlightMetadataUpdates,
        flushMetadataUpdate,
      )),
    ...Array.from(contentKeys, key =>
      drainUpdateKey(
        key,
        contentUpdateTimers.value,
        updateContentQueue.value,
        inFlightContentUpdates,
        flushContentUpdate,
      )),
  ])
  results.forEach((result) => {
    if (result.status === 'rejected') {
      console.error(result.reason)
    }
  })
}

function scheduleContentUpdate(key: string, delayMs = UPDATE_DEBOUNCE_TIME) {
  const pendingTimer = contentUpdateTimers.value.get(key)
  if (pendingTimer) {
    clearTimeout(pendingTimer)
  }

  const timer = setTimeout(() => {
    contentUpdateTimers.value.delete(key)
    void flushContentUpdate(key).catch(error => console.error(error))
  }, delayMs)

  contentUpdateTimers.value.set(key, timer)
}

function addToUpdateQueue(snippetId: number, data: SnippetsUpdate) {
  markUserEdit()
  const key = `${snippetId}`
  updateQueue.value.set(key, {
    snippetId,
    data: { ...updateQueue.value.get(key)?.data, ...data },
  })
  // Новый ввод сбрасывает backoff: пользователь активен, сохранение снова
  // пробуется быстро.
  retryAttemptsByKey.value.delete(key)

  if (inFlightMetadataUpdates.has(key)) {
    return
  }

  scheduleMetadataUpdate(snippetId)
}

function addToUpdateContentQueue(
  snippetId: number,
  contentId: number,
  data: SnippetContentsUpdate,
) {
  markUserEdit()
  const key = getContentUpdateKey(snippetId, contentId)
  updateContentQueue.value.set(key, {
    snippetId,
    contentId,
    data: { ...updateContentQueue.value.get(key)?.data, ...data },
  })
  retryAttemptsByKey.value.delete(key)

  if (inFlightContentPatches.value.has(key)) {
    return
  }

  scheduleContentUpdate(key)
}

function getPendingContentUpdate(snippetId: number, contentId: number) {
  const key = getContentUpdateKey(snippetId, contentId)
  const inFlight = inFlightContentPatches.value.get(key)
  const queued = updateContentQueue.value.get(key)?.data
  return inFlight && queued ? { ...inFlight, ...queued } : (queued ?? inFlight)
}

function isContentUpdateBusy(snippetId: number, contentId: number) {
  const key = getContentUpdateKey(snippetId, contentId)
  return (
    updateContentQueue.value.has(key) || inFlightContentPatches.value.has(key)
  )
}

function hasBusyContentUpdates() {
  return (
    updateContentQueue.value.size > 0
    || inFlightContentPatches.value.size > 0
    || updateQueue.value.size > 0
    || inFlightMetadataUpdates.size > 0
  )
}

function clearPendingSnippetUpdates() {
  for (const timer of metadataUpdateTimers.value.values()) {
    clearTimeout(timer)
  }
  for (const timer of contentUpdateTimers.value.values()) {
    clearTimeout(timer)
  }
  metadataUpdateTimers.value.clear()
  contentUpdateTimers.value.clear()
  updateQueue.value.clear()
  updateContentQueue.value.clear()
  retryAttemptsByKey.value.clear()
}

export function useSnippetUpdate() {
  return {
    addToUpdateContentQueue,
    addToUpdateQueue,
    clearPendingSnippetUpdates,
    flushPendingUpdates,
    flushSnippetContent,
    getPendingContentUpdate,
    hasBusyContentUpdates,
    isContentUpdateBusy,
  }
}
