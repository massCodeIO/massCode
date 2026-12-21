import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const mock = vi.hoisted(() => ({
  bumpNoteSaveRevision: vi.fn(),
  markUserEdit: vi.fn(),
  patch: vi.fn(),
}))
vi.mock('@/composables/useStorageMutation', () => ({
  markPersistedStorageMutation: vi.fn(),
  markUserEdit: mock.markUserEdit,
}))
vi.mock('@/utils', () => ({ isRetriableSaveError: () => false }))
vi.mock('~/renderer/services/api', () => ({
  api: { notes: { patchNotesByIdContent: mock.patch } },
}))
vi.mock('../useNotes', () => ({
  bumpNoteSaveRevision: mock.bumpNoteSaveRevision,
  notes: { value: [] },
  selectedNoteRecord: { value: undefined },
}))
vi.mock('../useNoteSearch', () => ({ notesBySearch: { value: [] } }))
beforeEach(() => {
  vi.resetModules()
  vi.resetAllMocks()
  vi.useFakeTimers()
})
afterEach(() => vi.useRealTimers())

it('waits for the in-flight save and newer edits before allowing navigation', async () => {
  let finish!: () => void
  mock.patch
    .mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve
        }),
    )
    .mockResolvedValue(undefined)
  const { updateNoteContent, flushNoteContent } = (
    await import('../useNoteContent')
  ).useNoteContent()
  updateNoteContent(1, 'before')
  await vi.advanceTimersByTimeAsync(500)
  updateNoteContent(1, 'after [[note:9|Planned]]')
  const done = vi.fn()
  const flush = flushNoteContent(1).then(done)
  await Promise.resolve()
  expect(done).not.toHaveBeenCalled()
  finish()
  await flush
  expect(mock.patch.mock.calls).toEqual([
    ['1', { content: 'before' }],
    ['1', { content: 'after [[note:9|Planned]]' }],
  ])
  expect(done).toHaveBeenCalledOnce()
})
it('keeps a rejected draft queued so explicit retry saves it', async () => {
  const error = new Error('SAVE_FAILED')
  mock.patch.mockRejectedValueOnce(error).mockResolvedValue(undefined)
  const { updateNoteContent, flushNoteContent } = (
    await import('../useNoteContent')
  ).useNoteContent()
  updateNoteContent(1, 'draft')
  await expect(flushNoteContent(1)).rejects.toBe(error)
  await flushNoteContent(1)
  expect(mock.patch).toHaveBeenCalledTimes(2)
  expect(mock.patch).toHaveBeenLastCalledWith('1', { content: 'draft' })
})

it('flushes all pending and in-flight notes and tolerates partial failures', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  let finishNote1!: () => void
  mock.patch
    .mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finishNote1 = resolve
        }),
    )
    .mockRejectedValueOnce(new Error('NOTE_2_FAILED'))
    .mockResolvedValueOnce(undefined)

  const { updateNoteContent, flushPendingNoteContent } = (
    await import('../useNoteContent')
  ).useNoteContent()

  updateNoteContent(1, 'in-flight')
  await vi.advanceTimersByTimeAsync(500)
  updateNoteContent(2, 'failing')
  updateNoteContent(3, 'debounced')

  const flush = flushPendingNoteContent()
  await Promise.resolve()
  expect(mock.patch).toHaveBeenCalledTimes(3)

  finishNote1()
  await flush

  expect(mock.patch.mock.calls).toEqual([
    ['1', { content: 'in-flight' }],
    ['2', { content: 'failing' }],
    ['3', { content: 'debounced' }],
  ])
})

it('marks user edit, reports queued busy state, bumps revision, and clears pending drafts', async () => {
  mock.patch.mockResolvedValue(undefined)
  const {
    clearPendingNoteContent,
    flushNoteContent,
    hasBusyNoteContentUpdates,
    updateNoteContent,
  } = (await import('../useNoteContent')).useNoteContent()

  expect(hasBusyNoteContentUpdates()).toBe(false)
  updateNoteContent(7, 'draft')
  expect(mock.markUserEdit).toHaveBeenCalledOnce()
  expect(hasBusyNoteContentUpdates()).toBe(true)

  clearPendingNoteContent()
  expect(hasBusyNoteContentUpdates()).toBe(false)
  await vi.advanceTimersByTimeAsync(1000)
  expect(mock.patch).not.toHaveBeenCalled()

  updateNoteContent(7, 'saved')
  await flushNoteContent(7)
  expect(mock.bumpNoteSaveRevision).toHaveBeenCalledWith(7)
})
