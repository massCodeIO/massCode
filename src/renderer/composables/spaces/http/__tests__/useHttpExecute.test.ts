import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, ref, shallowRef, watch } from 'vue'

Object.assign(globalThis, { computed, ref, shallowRef, watch })

async function setup(vaultPath: string | null = '/vault') {
  vi.resetModules()
  const currentRequest = shallowRef({
    id: 1,
    createdAt: 1,
    runtimeState: 'ready',
    runtimeRevision: 'missing',
    runtime: { version: 1, extractions: [], assertions: [] },
  })
  const currentDraft = ref({
    method: 'GET',
    url: 'https://example.test',
    headers: [],
    query: [],
    bodyType: 'none',
    body: null,
    formData: [],
    auth: { type: 'none' },
  })
  const listeners = new Map<string, (...args: unknown[]) => void>()
  const invoke = vi.fn<(channel: string, payload: unknown) => Promise<object>>(
    async () => ({ status: 200, sessionNames: [] }),
  )
  const on = vi.fn((channel: string, cb: (...args: unknown[]) => void) => {
    listeners.set(channel, cb)
  })
  const removeListeners = vi.fn((channel: string) => {
    listeners.delete(channel)
  })
  const saveCurrentRequest = vi.fn()
  const putRuntime = vi.fn()
  const httpState: { requestId: number, activePanel?: 'request' | 'folder' } = {
    requestId: 1,
  }
  vi.doMock('../useHttpRequests', () => ({
    useHttpRequests: () => ({
      currentRequest,
      currentDraft,
      isCurrentRequestLoading: ref(false),
      isCurrentRequestDirty: ref(true),
      saveCurrentRequest,
      discardCurrentRequestChanges: vi.fn(),
    }),
  }))
  vi.doMock('../useHttpApp', () => ({
    useHttpApp: () => ({ httpState }),
  }))
  vi.doMock('../useHttpEnvironments', () => ({
    useHttpEnvironments: () => ({ activeEnvironmentId: ref(null) }),
  }))
  vi.doMock('../useHttpSettings', () => ({
    useHttpSettings: () => ({ settings: {} }),
  }))
  vi.doMock('../useHttpSession', () => ({
    useHttpSession: () => ({
      sessionNames: ref([]),
      resetHttpSessionNames: vi.fn(),
    }),
  }))
  vi.doMock('@/composables/useDonations', () => ({
    useDonations: () => ({ incrementSent: vi.fn() }),
  }))
  vi.doMock('@/composables/useSonner', () => ({
    useSonner: () => ({ sonner: vi.fn() }),
  }))
  vi.doMock('@/composables/useStorageMutation', () => ({
    markPersistedStorageMutation: vi.fn(),
  }))
  vi.doMock('@/electron', () => ({
    ipc: { invoke, on, removeListeners },
    store: { preferences: { get: () => vaultPath } },
    i18n: { t: (key: string) => key },
  }))
  vi.doMock('@/services/api', () => ({
    api: { httpRequests: { putHttpRequestsByIdRuntime: putRuntime } },
  }))
  const runtime = (await import('../useHttpRuntime')).useHttpRuntime()
  const execute = (await import('../useHttpExecute')).useHttpExecute()
  return {
    runtime,
    execute,
    invoke,
    emitSse: (update: unknown) => listeners.get('spaces:http:sse-event')?.({}, update),
    saveCurrentRequest,
    putRuntime,
    currentRequest,
    currentDraft,
    httpState,
  }
}

beforeEach(() => vi.clearAllMocks())

describe('hTTP draft execution', () => {
  it('does not send the hidden request from a folder panel', async () => {
    const { execute, invoke, httpState } = await setup()
    httpState.activePanel = 'folder'
    expect(await execute.executeCurrentRequest()).toBeNull()
    expect(invoke).not.toHaveBeenCalled()
  })

  it('cancels on selection change and waits for execution to settle before another Send', async () => {
    const { execute, invoke, currentRequest, httpState } = await setup()
    let finish!: (response: object) => void
    invoke.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve
        }),
    )
    const pending = execute.executeCurrentRequest()
    expect(execute.isExecuting.value).toBe(true)

    httpState.requestId = 2
    currentRequest.value = { ...currentRequest.value, id: 2 }
    expect(invoke).toHaveBeenCalledWith('spaces:http:cancel', undefined)
    // The cancellation acknowledgement does not release main's execution lock.
    await Promise.resolve()
    expect(execute.isExecuting.value).toBe(true)
    expect(await execute.executeCurrentRequest()).toBeNull()
    expect(
      invoke.mock.calls.filter(
        ([channel]) => channel === 'spaces:http:execute',
      ),
    ).toHaveLength(1)

    finish({ status: 200, sessionNames: ['stale'] })
    expect(await pending).toBeNull()
    expect(execute.lastResponse.value).toBeNull()
    expect(execute.isExecuting.value).toBe(false)
    expect(await execute.executeCurrentRequest()).not.toBeNull()
  })

  it('releases the busy state when invalidated execution rejects', async () => {
    const { execute, invoke } = await setup()
    let reject!: (error: Error) => void
    invoke.mockImplementationOnce(
      () =>
        new Promise((_resolve, fail) => {
          reject = fail
        }),
    )
    const pending = execute.executeCurrentRequest()
    execute.resetHttpExecuteState()
    expect(execute.isExecuting.value).toBe(true)
    reject(new Error('aborted'))
    expect(await pending).toBeNull()
    expect(execute.isExecuting.value).toBe(false)
    expect(execute.lastError.value).toBeNull()
  })

  it('sends a snapshot of unsaved rules without saving or clearing dirty state', async () => {
    const { runtime, execute, invoke, saveCurrentRequest, putRuntime }
      = await setup()
    runtime.draft.value.assertions.push({
      name: 'Draft',
      source: 'status',
      operator: 'eq',
      expected: 201,
    })
    expect(await execute.executeCurrentRequest()).not.toBeNull()
    expect(invoke).toHaveBeenCalledWith(
      'spaces:http:execute',
      expect.objectContaining({
        runtime: {
          version: 1,
          extractions: [],
          assertions: [
            { name: 'Draft', source: 'status', operator: 'eq', expected: 201 },
          ],
        },
      }),
    )
    runtime.draft.value.assertions[0]!.expected = 202
    expect(invoke.mock.calls[0]?.[1]).toMatchObject({
      runtime: { assertions: [{ expected: 201 }] },
    })
    expect(runtime.requestDirty.value).toBe(true)
    expect(saveCurrentRequest).not.toHaveBeenCalled()
    expect(putRuntime).not.toHaveBeenCalled()
  })

  it('reveals invalid raw input and focuses its field without sending or saving', async () => {
    const { runtime, execute, invoke, saveCurrentRequest, putRuntime }
      = await setup()
    runtime.draft.value.assertions.push({
      name: 'Draft',
      source: 'status',
      operator: 'eq',
      expected: 200,
    })
    runtime.setExpected(0, 'not JSON')
    expect(await execute.executeCurrentRequest()).toBeNull()
    expect(runtime.fieldError('assertions', 0, 'expected')).toBe(
      'expectedValue',
    )
    expect(runtime.focusTarget.value).toEqual({
      group: 'assertions',
      index: 0,
      field: 'expected',
    })
    expect(invoke).not.toHaveBeenCalled()
    expect(saveCurrentRequest).not.toHaveBeenCalled()
    expect(putRuntime).not.toHaveBeenCalled()
  })
})

it('consumes a saved response with its exact input without replacing the dirty draft', async () => {
  const { execute, currentDraft } = await setup()
  currentDraft.value.url = 'https://example.test/dirty'
  const consume = execute.captureSavedExecutionResult()
  const request = {
    ...structuredClone(JSON.parse(JSON.stringify(currentDraft.value))),
    url: 'https://example.test/saved',
  }
  const receipt = {
    vault: '/vault',
    requestCreatedAt: 1,
    payload: { requestId: 1, environmentId: null, request },
  }
  expect(
    consume(
      receipt as any,
      { status: 200, body: 'fresh saved response' } as any,
    ),
  ).toBe(true)
  expect(execute.lastResponse.value?.body).toBe('fresh saved response')
  expect(execute.lastExecutionRequest.value?.url).toBe(
    'https://example.test/saved',
  )
  expect(currentDraft.value.url).toBe('https://example.test/dirty')
})
it('consumes a saved response for the default vault (null preference)', async () => {
  const { execute, currentDraft } = await setup(null)
  const consume = execute.captureSavedExecutionResult()
  const receipt = {
    vault: '',
    requestCreatedAt: 1,
    payload: {
      requestId: 1,
      environmentId: null,
      request: JSON.parse(JSON.stringify(currentDraft.value)),
    },
  }
  expect(consume(receipt as any, { status: 200, body: 'ok' } as any)).toBe(
    true,
  )
  expect(execute.lastResponse.value?.body).toBe('ok')
})
it('does not attach a late saved response to another or reselected request', async () => {
  const { execute, currentRequest, currentDraft, httpState } = await setup()
  const consume = execute.captureSavedExecutionResult()
  const receipt = {
    vault: '/vault',
    requestCreatedAt: 1,
    payload: {
      requestId: 1,
      environmentId: null,
      request: JSON.parse(JSON.stringify(currentDraft.value)),
    },
  }
  currentRequest.value = { ...currentRequest.value, id: 2 }
  httpState.requestId = 2
  execute.lastResponse.value = { body: 'other response' } as any
  expect(consume(receipt, { body: 'late' } as any)).toBe(false)
  expect(execute.lastResponse.value?.body).toBe('other response')
  currentRequest.value = { ...currentRequest.value, id: 1 }
  httpState.requestId = 1
  expect(consume(receipt, { body: 'late' } as any)).toBe(false)
})

it('streams live SSE events by streamId and sends stop mode on stopStream', async () => {
  const { execute, invoke, emitSse } = await setup()
  let finish!: (response: object) => void
  invoke.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve
      }),
  )
  const pending = execute.executeCurrentRequest()
  const streamId = (invoke.mock.calls[0]?.[1] as { streamId: string }).streamId
  expect(streamId).toBeTruthy()

  emitSse({
    type: 'start',
    streamId: 'other-stream',
    status: 200,
    headers: [],
  })
  expect(execute.isStreaming.value).toBe(false)

  emitSse({
    type: 'start',
    streamId,
    status: 200,
    headers: [{ key: 'content-type', value: 'text/event-stream' }],
  })
  expect(execute.isStreaming.value).toBe(true)
  expect(execute.lastResponse.value?.bodyKind).toBe('sse')

  emitSse({
    type: 'events',
    streamId,
    events: [{ index: 1, time: 100, event: 'message', data: 'chunk', sizeBytes: 5 }],
    sizeBytes: 17,
    durationMs: 25,
    totalEvents: 1,
    droppedEvents: 0,
  })
  expect(execute.lastResponse.value?.sse?.events).toHaveLength(1)
  expect(execute.lastResponse.value?.sse?.events[0]?.data).toBe('chunk')

  await execute.stopStream()
  expect(invoke).toHaveBeenCalledWith('spaces:http:cancel', { mode: 'stop' })

  finish({
    status: 200,
    statusText: '',
    headers: [{ key: 'content-type', value: 'text/event-stream' }],
    body: 'data: chunk\n\n',
    bodyKind: 'sse',
    durationMs: 30,
    sizeBytes: 17,
    truncated: false,
    sse: {
      events: [{ index: 1, time: 100, event: 'message', data: 'chunk', sizeBytes: 5 }],
      totalEvents: 1,
      droppedEvents: 0,
      stopped: true,
    },
    sessionNames: [],
  })
  await pending
  expect(execute.isStreaming.value).toBe(false)
  expect(execute.lastResponse.value?.sse?.stopped).toBe(true)
})
