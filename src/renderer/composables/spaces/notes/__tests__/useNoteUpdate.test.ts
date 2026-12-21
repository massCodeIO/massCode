import { afterEach, describe, expect, it, vi } from 'vitest'

async function setup() {
  vi.resetModules()
  vi.useFakeTimers()

  const updateNote = vi.fn(async (..._args: unknown[]): Promise<void> => undefined)
  const markUserEdit = vi.fn()
  const isRetriableSaveError = vi.fn(() => false)

  vi.doMock('../useNotes', () => ({
    useNotes: () => ({ updateNote }),
  }))
  vi.doMock('@/composables/useStorageMutation', () => ({ markUserEdit }))
  vi.doMock('@/utils', () => ({ isRetriableSaveError }))

  const { useNoteUpdate } = await import('../useNoteUpdate')
  return {
    ...useNoteUpdate(),
    updateNote,
    markUserEdit,
    isRetriableSaveError,
  }
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.clearAllTimers()
  vi.useRealTimers()
})

describe('note metadata debounce and flush', () => {
  it('keeps debounce timers independent per note', async () => {
    const context = await setup()

    context.addToUpdateQueue(1, { name: 'Note A' })
    await vi.advanceTimersByTimeAsync(250)
    context.addToUpdateQueue(2, { name: 'Note B' })

    await vi.advanceTimersByTimeAsync(249)
    expect(context.updateNote).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(1)
    expect(context.updateNote).toHaveBeenCalledExactlyOnceWith(1, {
      name: 'Note A',
    })

    await vi.advanceTimersByTimeAsync(250)
    expect(context.updateNote).toHaveBeenCalledTimes(2)
    expect(context.updateNote).toHaveBeenNthCalledWith(2, 2, {
      name: 'Note B',
    })
  })

  it('merges multiple metadata fields for the same note within the debounce window', async () => {
    const context = await setup()

    context.addToUpdateQueue(1, { name: 'First' })
    await vi.advanceTimersByTimeAsync(200)
    context.addToUpdateQueue(1, { folderId: 5 })
    await vi.advanceTimersByTimeAsync(500)

    expect(context.updateNote).toHaveBeenCalledExactlyOnceWith(1, {
      name: 'First',
      folderId: 5,
    })
  })

  it('waits for an in-flight update and drains newer edits without concurrent writes', async () => {
    const context = await setup()
    let finish!: () => void
    context.updateNote.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve
        }),
    )

    context.addToUpdateQueue(1, { name: 'First' })
    await vi.advanceTimersByTimeAsync(500)
    expect(context.updateNote).toHaveBeenCalledTimes(1)

    context.addToUpdateQueue(1, { name: 'Second' })
    expect(context.updateNote).toHaveBeenCalledTimes(1)

    let settled = false
    const flushPromise = context.flushPendingUpdates().then(() => {
      settled = true
    })
    await Promise.resolve()
    expect(settled).toBe(false)

    finish()
    await flushPromise
    expect(settled).toBe(true)
    expect(context.updateNote).toHaveBeenCalledTimes(2)
    expect(context.updateNote).toHaveBeenNthCalledWith(2, 1, {
      name: 'Second',
    })
  })

  it('flushes queued debounced updates, in-flight updates, and tolerates partial failures', async () => {
    const context = await setup()
    const error = new Error('TEMPORARY_FAILURE')
    context.isRetriableSaveError.mockReturnValue(true)
    vi.spyOn(console, 'error').mockImplementation(() => {})

    let finishNote1!: () => void
    context.updateNote
      .mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            finishNote1 = resolve
          }),
      )
      .mockRejectedValueOnce(error)
      .mockResolvedValueOnce(undefined)

    context.addToUpdateQueue(1, { name: 'In-flight' })
    await vi.advanceTimersByTimeAsync(500)
    context.addToUpdateQueue(2, { name: 'Failing' })
    context.addToUpdateQueue(3, { name: 'Pending' })

    const flushPromise = context.flushPendingUpdates()
    await Promise.resolve()
    expect(context.updateNote).toHaveBeenCalledTimes(3)

    finishNote1()
    await flushPromise

    expect(context.updateNote).toHaveBeenNthCalledWith(1, 1, {
      name: 'In-flight',
    })
    expect(context.updateNote).toHaveBeenNthCalledWith(2, 2, {
      name: 'Failing',
    })
    expect(context.updateNote).toHaveBeenNthCalledWith(3, 3, {
      name: 'Pending',
    })
  })

  it('tracks busy state and clears queued metadata updates', async () => {
    const context = await setup()
    expect(context.hasBusyNoteUpdates()).toBe(false)

    context.addToUpdateQueue(1, { name: 'Pending' })
    expect(context.hasBusyNoteUpdates()).toBe(true)

    context.clearPendingNoteUpdates()
    expect(context.hasBusyNoteUpdates()).toBe(false)
    await vi.advanceTimersByTimeAsync(1000)
    expect(context.updateNote).not.toHaveBeenCalled()
  })
})
