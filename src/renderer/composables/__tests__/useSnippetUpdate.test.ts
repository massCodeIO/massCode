import { afterEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'

globalThis.ref = ref

async function setup() {
  vi.resetModules()
  vi.useFakeTimers()
  const updateSnippet = vi.fn(
    async (..._args: unknown[]): Promise<void> => undefined,
  )
  const updateSnippetContent = vi.fn(
    async (..._args: unknown[]): Promise<void> => undefined,
  )
  const isRetriableSaveError = vi.fn(() => false)
  vi.doMock('../useSnippets', () => ({
    useSnippets: () => ({ updateSnippet, updateSnippetContent }),
  }))
  vi.doMock('../useStorageMutation', () => ({ markUserEdit: vi.fn() }))
  vi.doMock('@/utils', () => ({ isRetriableSaveError }))
  const { useSnippetUpdate } = await import('../useSnippetUpdate')
  return {
    ...useSnippetUpdate(),
    updateSnippet,
    updateSnippetContent,
    isRetriableSaveError,
  }
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.clearAllTimers()
  vi.useRealTimers()
})

describe('snippet content persistence', () => {
  const content = (value: string) => ({
    label: 'main',
    language: 'javascript',
    value,
  })

  it('keeps the final text and pending label within the debounce window', async () => {
    const context = await setup()
    context.addToUpdateContentQueue(1, 11, { value: 'edited' })
    context.addToUpdateContentQueue(1, 11, { label: 'renamed' })
    await vi.advanceTimersByTimeAsync(200)
    context.addToUpdateContentQueue(1, 11, { value: 'original' })
    await vi.advanceTimersByTimeAsync(499)
    expect(context.updateSnippetContent).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(context.updateSnippetContent).toHaveBeenCalledExactlyOnceWith(
      1,
      11,
      { label: 'renamed', value: 'original' },
    )
  })

  it('flushes only the requested fragment without waiting for debounce', async () => {
    const context = await setup()
    context.addToUpdateContentQueue(1, 11, content('AI edit'))
    context.addToUpdateContentQueue(2, 22, content('Another edit'))
    await context.flushSnippetContent(1, 11)
    expect(context.updateSnippetContent).toHaveBeenCalledExactlyOnceWith(
      1,
      11,
      content('AI edit'),
    )
    expect(context.isContentUpdateBusy(1, 11)).toBe(false)
    expect(context.getPendingContentUpdate(2, 22)).toEqual(
      content('Another edit'),
    )
    await vi.advanceTimersByTimeAsync(500)
    expect(context.updateSnippetContent).toHaveBeenCalledTimes(2)
  })

  it('waits for an in-flight save and drains newer edits without concurrent writes', async () => {
    const context = await setup()
    let finish!: () => void
    context.updateSnippetContent.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve
        }),
    )
    context.addToUpdateContentQueue(1, 11, content('first'))
    await vi.advanceTimersByTimeAsync(500)
    context.addToUpdateContentQueue(1, 11, content('latest'))
    const flushed = vi.fn()
    const first = context.flushSnippetContent(1, 11).then(flushed)
    const duplicate = context.flushSnippetContent(1, 11)
    await Promise.resolve()
    expect(flushed).not.toHaveBeenCalled()
    expect(context.updateSnippetContent).toHaveBeenCalledTimes(1)
    finish()
    await Promise.all([first, duplicate])
    expect(context.updateSnippetContent).toHaveBeenCalledTimes(2)
    expect(context.updateSnippetContent).toHaveBeenLastCalledWith(
      1,
      11,
      content('latest'),
    )
    expect(context.isContentUpdateBusy(1, 11)).toBe(false)
  })

  it('exposes the latest text when Undo is queued during an in-flight save', async () => {
    const context = await setup()
    let finish!: () => void
    context.updateSnippetContent.mockImplementationOnce(
      () => new Promise<void>(resolve => (finish = resolve)),
    )
    context.addToUpdateContentQueue(1, 11, { value: 'edited' })
    await vi.advanceTimersByTimeAsync(500)
    expect(context.getPendingContentUpdate(1, 11)).toEqual({ value: 'edited' })

    context.addToUpdateContentQueue(1, 11, { value: 'original' })
    expect(context.getPendingContentUpdate(1, 11)).toEqual({
      value: 'original',
    })
    expect(context.getPendingContentUpdate(1, 22)).toBeUndefined()
    expect(context.updateSnippetContent).toHaveBeenCalledTimes(1)

    finish()
    await vi.advanceTimersByTimeAsync(500)
    expect(context.updateSnippetContent).toHaveBeenNthCalledWith(2, 1, 11, {
      value: 'original',
    })
    expect(context.getPendingContentUpdate(1, 11)).toBeUndefined()
  })

  it('preserves older fields on a transient failure and retries the latest text', async () => {
    const context = await setup()
    context.isRetriableSaveError.mockReturnValueOnce(true)
    vi.spyOn(console, 'error').mockImplementationOnce(() => {})
    let fail!: (error: Error) => void
    context.updateSnippetContent.mockImplementationOnce(
      () => new Promise<void>((_resolve, reject) => (fail = reject)),
    )
    context.addToUpdateContentQueue(1, 11, {
      label: 'renamed',
      value: 'edited',
    })
    await vi.advanceTimersByTimeAsync(500)
    context.addToUpdateContentQueue(1, 11, { value: 'original' })
    expect(context.getPendingContentUpdate(1, 11)).toEqual({
      label: 'renamed',
      value: 'original',
    })

    fail(new Error('TEMPORARY_FAILURE'))
    await vi.advanceTimersByTimeAsync(2000)
    expect(context.updateSnippetContent).toHaveBeenNthCalledWith(2, 1, 11, {
      label: 'renamed',
      value: 'original',
    })
    expect(context.isContentUpdateBusy(1, 11)).toBe(false)
  })

  it('keeps unsaved text alongside a newer rename after permanent failures', async () => {
    const context = await setup()
    const error = new Error('WRITE_DENIED')
    let fail!: (error: Error) => void
    context.updateSnippetContent
      .mockImplementationOnce(
        () => new Promise<void>((_resolve, reject) => (fail = reject)),
      )
      .mockRejectedValueOnce(error)
    vi.spyOn(console, 'error').mockImplementationOnce(() => {})

    context.addToUpdateContentQueue(1, 11, { value: 'edited' })
    const firstSave = context.flushSnippetContent(1, 11)
    context.addToUpdateContentQueue(1, 11, { label: 'renamed' })
    fail(error)
    await expect(firstSave).rejects.toThrow('WRITE_DENIED')

    const patch = { label: 'renamed', value: 'edited' }
    await vi.advanceTimersByTimeAsync(60_000)
    expect(context.updateSnippetContent).toHaveBeenCalledTimes(2)
    expect(context.updateSnippetContent).toHaveBeenLastCalledWith(1, 11, patch)
    expect(context.getPendingContentUpdate(1, 11)).toEqual(patch)

    await context.flushSnippetContent(1, 11)
    expect(context.updateSnippetContent).toHaveBeenNthCalledWith(
      3,
      1,
      11,
      patch,
    )
    expect(context.isContentUpdateBusy(1, 11)).toBe(false)
  })

  it('rejects an unsuccessful flush and keeps the latest draft for explicit retry', async () => {
    const context = await setup()
    context.updateSnippetContent.mockRejectedValueOnce(
      new Error('WRITE_DENIED'),
    )
    context.addToUpdateContentQueue(1, 11, content('unsaved'))
    await expect(context.flushSnippetContent(1, 11)).rejects.toThrow(
      'WRITE_DENIED',
    )
    expect(context.getPendingContentUpdate(1, 11)).toEqual(content('unsaved'))
    await vi.advanceTimersByTimeAsync(60_000)
    expect(context.updateSnippetContent).toHaveBeenCalledTimes(1)
    await context.flushSnippetContent(1, 11)
    expect(context.isContentUpdateBusy(1, 11)).toBe(false)
  })
})

describe('snippet metadata debounce', () => {
  it.each([true, false])(
    'preserves both fields when description is first: %s',
    async (descriptionFirst) => {
      const context = await setup()
      const changes = [
        { description: 'New description' },
        { name: 'New name' },
      ]
      if (!descriptionFirst)
        changes.reverse()
      context.addToUpdateQueue(1, changes[0]!)
      await vi.advanceTimersByTimeAsync(200)
      context.addToUpdateQueue(1, changes[1]!)
      await vi.advanceTimersByTimeAsync(499)
      expect(context.updateSnippet).not.toHaveBeenCalled()
      await vi.advanceTimersByTimeAsync(1)
      expect(context.updateSnippet).toHaveBeenCalledExactlyOnceWith(1, {
        name: 'New name',
        description: 'New description',
      })
    },
  )

  it('keeps the latest field value, including an empty description', async () => {
    const context = await setup()
    context.addToUpdateQueue(1, {
      description: 'Old description',
      name: 'First',
    })
    context.addToUpdateQueue(1, { description: '' })
    context.addToUpdateQueue(1, { name: 'Last' })
    await vi.advanceTimersByTimeAsync(500)
    expect(context.updateSnippet).toHaveBeenCalledExactlyOnceWith(1, {
      name: 'Last',
      description: '',
    })
  })

  it('keeps updates for different snippets separate', async () => {
    const context = await setup()
    context.addToUpdateQueue(1, { description: 'A' })
    context.addToUpdateQueue(2, { name: 'B' })
    context.addToUpdateQueue(1, { name: 'A' })
    await vi.advanceTimersByTimeAsync(500)
    expect(context.updateSnippet).toHaveBeenCalledTimes(2)
    expect(context.updateSnippet).toHaveBeenCalledWith(1, {
      description: 'A',
      name: 'A',
    })
    expect(context.updateSnippet).toHaveBeenCalledWith(2, { name: 'B' })
  })

  it('marks updates busy while metadata is debounced or in flight', async () => {
    const context = await setup()
    let finish!: () => void
    context.updateSnippet.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve
        }),
    )

    expect(context.hasBusyContentUpdates()).toBe(false)
    context.addToUpdateQueue(1, { name: 'Renamed' })
    expect(context.hasBusyContentUpdates()).toBe(true)

    await vi.advanceTimersByTimeAsync(500)
    expect(context.updateSnippet).toHaveBeenCalledTimes(1)
    expect(context.hasBusyContentUpdates()).toBe(true)

    finish()
    await Promise.resolve()
    await Promise.resolve()
    expect(context.hasBusyContentUpdates()).toBe(false)
  })

  it('merges queued metadata edits on transient failure and stays busy until retry succeeds', async () => {
    const context = await setup()
    context.isRetriableSaveError.mockReturnValueOnce(true)
    vi.spyOn(console, 'error').mockImplementationOnce(() => {})
    let fail!: (error: Error) => void
    context.updateSnippet
      .mockImplementationOnce(
        () => new Promise<void>((_resolve, reject) => (fail = reject)),
      )
      .mockResolvedValueOnce(undefined)

    context.addToUpdateQueue(1, { name: 'Renamed' })
    await vi.advanceTimersByTimeAsync(500)

    context.addToUpdateQueue(1, { description: 'Follow-up' })
    expect(context.updateSnippet).toHaveBeenCalledTimes(1)
    expect(context.hasBusyContentUpdates()).toBe(true)

    fail(new Error('TEMPORARY_FAILURE'))
    await vi.advanceTimersByTimeAsync(1999)
    expect(context.updateSnippet).toHaveBeenCalledTimes(1)
    expect(context.hasBusyContentUpdates()).toBe(true)

    await vi.advanceTimersByTimeAsync(1)
    expect(context.updateSnippet).toHaveBeenNthCalledWith(2, 1, {
      name: 'Renamed',
      description: 'Follow-up',
    })
    expect(context.hasBusyContentUpdates()).toBe(false)
  })
})

describe('flushPendingUpdates', () => {
  it('flushes debounced metadata, debounced content, and in-flight metadata with follow-up edits', async () => {
    const context = await setup()
    let finishMetadata!: () => void
    context.updateSnippet
      .mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            finishMetadata = resolve
          }),
      )
      .mockResolvedValue(undefined)

    context.addToUpdateQueue(1, { name: 'Initial' })
    await vi.advanceTimersByTimeAsync(500)
    expect(context.updateSnippet).toHaveBeenCalledTimes(1)

    // Edit during in-flight metadata PATCH must not fire concurrently.
    context.addToUpdateQueue(1, { description: 'Follow-up' })
    context.addToUpdateQueue(2, { name: 'Debounced snippet' })
    context.addToUpdateContentQueue(2, 22, { value: 'Debounced code' })
    expect(context.updateSnippet).toHaveBeenCalledTimes(1)
    expect(context.updateSnippetContent).not.toHaveBeenCalled()

    let settled = false
    const flushPromise = context.flushPendingUpdates().then(() => {
      settled = true
    })
    await Promise.resolve()
    expect(settled).toBe(false)
    expect(context.updateSnippet).toHaveBeenCalledTimes(2)
    expect(context.updateSnippetContent).toHaveBeenCalledExactlyOnceWith(2, 22, {
      value: 'Debounced code',
    })

    finishMetadata()
    await flushPromise

    expect(settled).toBe(true)
    expect(context.updateSnippet).toHaveBeenCalledTimes(3)
    expect(context.updateSnippet).toHaveBeenNthCalledWith(3, 1, {
      description: 'Follow-up',
    })
  })

  it('does not loop on retriable metadata or content errors and still flushes other items', async () => {
    const context = await setup()
    context.isRetriableSaveError.mockReturnValue(true)
    vi.spyOn(console, 'error').mockImplementation(() => {})

    context.updateSnippet
      .mockRejectedValueOnce(new Error('METADATA_503'))
      .mockResolvedValueOnce(undefined)
    context.updateSnippetContent.mockRejectedValueOnce(new Error('CONTENT_503'))

    context.addToUpdateQueue(1, { name: 'Failing metadata' })
    context.addToUpdateQueue(2, { name: 'Healthy metadata' })
    context.addToUpdateContentQueue(1, 11, { value: 'Failing content' })

    await context.flushPendingUpdates()

    expect(context.updateSnippet).toHaveBeenCalledTimes(2)
    expect(context.updateSnippet).toHaveBeenNthCalledWith(2, 2, {
      name: 'Healthy metadata',
    })
    expect(context.updateSnippetContent).toHaveBeenCalledTimes(1)
    expect(context.getPendingContentUpdate(1, 11)).toEqual({
      value: 'Failing content',
    })
  })

  it('clears queued metadata and content updates without firing timers', async () => {
    const context = await setup()
    context.addToUpdateQueue(1, { name: 'Pending meta' })
    context.addToUpdateContentQueue(1, 11, { value: 'Pending code' })
    expect(context.hasBusyContentUpdates()).toBe(true)

    context.clearPendingSnippetUpdates()
    expect(context.hasBusyContentUpdates()).toBe(false)
    await vi.advanceTimersByTimeAsync(1000)
    expect(context.updateSnippet).not.toHaveBeenCalled()
    expect(context.updateSnippetContent).not.toHaveBeenCalled()
  })
})
