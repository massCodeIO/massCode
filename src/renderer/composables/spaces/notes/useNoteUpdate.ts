import { markUserEdit } from '@/composables/useStorageMutation'
import { isRetriableSaveError } from '@/utils'
import { useNotes } from './useNotes'

type NoteUpdatePayload = Parameters<ReturnType<typeof useNotes>['updateNote']>[1]

const UPDATE_DEBOUNCE_TIME = 500
const UPDATE_RETRY_TIME = 2000
const UPDATE_RETRY_MAX_TIME = 60_000

const { updateNote } = useNotes()
const updateQueue = new Map<number, NoteUpdatePayload>()
const updateTimers = new Map<number, ReturnType<typeof setTimeout>>()
const inFlightUpdates = new Map<number, Promise<void>>()
const retryAttemptsByNoteId = new Map<number, number>()

function nextRetryDelay(noteId: number): number {
  const attempts = (retryAttemptsByNoteId.get(noteId) ?? 0) + 1
  retryAttemptsByNoteId.set(noteId, attempts)
  return Math.min(
    UPDATE_RETRY_TIME * 2 ** (attempts - 1),
    UPDATE_RETRY_MAX_TIME,
  )
}

function clearUpdateTimer(noteId: number) {
  const timer = updateTimers.get(noteId)
  if (timer) {
    clearTimeout(timer)
    updateTimers.delete(noteId)
  }
}

function scheduleUpdate(noteId: number, delayMs = UPDATE_DEBOUNCE_TIME) {
  clearUpdateTimer(noteId)

  const timer = setTimeout(() => {
    updateTimers.delete(noteId)
    void flushUpdate(noteId).catch(error => console.error(error))
  }, delayMs)

  updateTimers.set(noteId, timer)
}

function flushUpdate(noteId: number): Promise<void> {
  const pending = inFlightUpdates.get(noteId)
  if (pending)
    return pending

  const data = updateQueue.get(noteId)
  if (!data)
    return Promise.resolve()

  clearUpdateTimer(noteId)
  updateQueue.delete(noteId)

  const saving = (async () => {
    let failed = false
    let shouldRetry = false
    try {
      await updateNote(noteId, data)
      retryAttemptsByNoteId.delete(noteId)
    }
    catch (error) {
      failed = true
      shouldRetry = isRetriableSaveError(error)
      if (shouldRetry) {
        const queued = updateQueue.get(noteId)
        updateQueue.set(noteId, queued ? { ...data, ...queued } : data)
      }
      throw error
    }
    finally {
      inFlightUpdates.delete(noteId)
      const queued = updateQueue.get(noteId)
      if (queued && (!failed || shouldRetry || queued !== data)) {
        scheduleUpdate(
          noteId,
          shouldRetry ? nextRetryDelay(noteId) : undefined,
        )
      }
    }
  })()

  inFlightUpdates.set(noteId, saving)
  return saving
}

async function drainNoteUpdate(noteId: number): Promise<void> {
  do {
    clearUpdateTimer(noteId)
    await flushUpdate(noteId)
  } while (updateQueue.has(noteId) || inFlightUpdates.has(noteId))
}

async function flushPendingUpdates(): Promise<void> {
  const noteIds = new Set([
    ...updateQueue.keys(),
    ...updateTimers.keys(),
    ...inFlightUpdates.keys(),
  ])
  const results = await Promise.allSettled(
    Array.from(noteIds, noteId => drainNoteUpdate(noteId)),
  )
  results.forEach((result) => {
    if (result.status === 'rejected') {
      console.error(result.reason)
    }
  })
}

function addToUpdateQueue(noteId: number, data: NoteUpdatePayload) {
  markUserEdit()
  updateQueue.set(noteId, { ...updateQueue.get(noteId), ...data })
  retryAttemptsByNoteId.delete(noteId)

  if (inFlightUpdates.has(noteId)) {
    return
  }

  scheduleUpdate(noteId)
}

function hasBusyNoteUpdates() {
  return (
    updateQueue.size > 0
    || updateTimers.size > 0
    || inFlightUpdates.size > 0
  )
}

function clearPendingNoteUpdates() {
  for (const timer of updateTimers.values()) {
    clearTimeout(timer)
  }
  updateTimers.clear()
  updateQueue.clear()
  retryAttemptsByNoteId.clear()
}

export function useNoteUpdate() {
  return {
    addToUpdateQueue,
    clearPendingNoteUpdates,
    flushPendingUpdates,
    hasBusyNoteUpdates,
  }
}
