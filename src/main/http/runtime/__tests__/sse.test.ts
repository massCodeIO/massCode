import type { RequestListener } from 'node:http'
import type { HttpSseStreamUpdate } from '../../../../shared/httpSse'
import type { HttpExecutePayload } from '../../../types/http'
import { createServer } from 'node:http'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { HttpCookieJar } from '../../cookies/jar'
import { httpConsole } from '../../devtools/console'
import { executeHttpRequest } from '../execute'
import { resetHttpSession } from '../session'

const state = vi.hoisted(() => ({
  jar: null as any,
  historyEntries: [] as any[],
}))

vi.mock('../../cookies/store', () => ({ getHttpCookieJar: () => state.jar }))
vi.mock('../../secrets', () => ({ getEnvironmentSecrets: () => ({}) }))
vi.mock('../../../storage/providers/markdown/runtime/paths', () => ({
  getVaultPath: () => '/sse-test',
}))
vi.mock('../../../storage', () => ({
  useHttpStorage: () => ({
    environments: {
      getActiveEnvironmentId: () => null,
      getEnvironments: () => [],
    },
    history: {
      appendEntry: (entry: any) => {
        state.historyEntries.push(entry)
        return { id: state.historyEntries.length }
      },
    },
  }),
}))

const servers: ReturnType<typeof createServer>[] = []
async function server(handler: RequestListener) {
  const instance = createServer(handler)
  servers.push(instance)
  await new Promise<void>((resolve, reject) => {
    instance.once('error', reject)
    instance.listen(0, '127.0.0.1', resolve)
  })
  return `http://127.0.0.1:${(instance.address() as { port: number }).port}`
}

function makePayload(
  url: string,
  overrides: Partial<HttpExecutePayload> = {},
): HttpExecutePayload {
  return {
    requestId: null,
    environmentId: null,
    streamId: 'stream-1',
    request: {
      method: 'GET',
      url,
      headers: [{ key: 'Accept', value: 'text/event-stream' }],
      query: [],
      auth: { type: 'none' },
      bodyType: 'none',
      body: null,
      formData: [],
    },
    transport: { followRedirects: true, timeoutMs: 1000 },
    ...overrides,
  }
}

beforeEach(() => {
  resetHttpSession()
  httpConsole.clear()
  state.historyEntries = []
  state.jar = new HttpCookieJar()
  state.jar.enabled = () => false
})

afterEach(async () => {
  for (const instance of servers.splice(0)) {
    instance.closeAllConnections()
    await new Promise<void>(resolve => instance.close(() => resolve()))
  }
})

it('streams text/event-stream events incrementally and saves history snapshot', async () => {
  const origin = await server((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' })
    res.write('event: start\ndata: {"step":1}\n\n')
    setTimeout(() => {
      res.write('id: 2\ndata: {"step":2}\n\n')
      res.end()
    }, 80)
  })

  const updates: HttpSseStreamUpdate[] = []
  const result = await executeHttpRequest(
    makePayload(origin),
    undefined,
    undefined,
    undefined,
    {
      onSse: update => updates.push(update),
    },
  )

  expect(result.status).toBe(200)
  expect(result.bodyKind).toBe('sse')
  expect(result.error).toBeUndefined()
  expect(result.sse?.totalEvents).toBe(2)
  expect(result.sse?.events.map(e => ({ event: e.event, data: e.data, id: e.id }))).toEqual([
    { event: 'start', data: '{"step":1}', id: undefined },
    { event: 'message', data: '{"step":2}', id: '2' },
  ])
  expect(updates[0]).toMatchObject({ type: 'start', streamId: 'stream-1', status: 200 })
  expect(updates.filter(u => u.type === 'events').length).toBeGreaterThanOrEqual(2)
  expect(state.historyEntries).toHaveLength(1)
  expect(state.historyEntries[0]?.snapshot?.response.bodyKind).toBe('sse')
})

it('stops an active SSE stream gracefully while preserving received events', async () => {
  let closedOnServer = false
  const origin = await server((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/event-stream' })
    res.write('data: first\n\n')
    res.on('close', () => {
      closedOnServer = true
    })
    req.on('close', () => {
      closedOnServer = true
    })
  })

  let stopFn: (() => void) | undefined
  const updates: HttpSseStreamUpdate[] = []
  const result = await executeHttpRequest(
    makePayload(origin),
    undefined,
    undefined,
    undefined,
    {
      onStreamReady: (stop) => {
        stopFn = stop
      },
      onSse: (update) => {
        updates.push(update)
        if (update.type === 'events' && update.totalEvents >= 1)
          stopFn?.()
      },
    },
  )

  await vi.waitFor(() => expect(closedOnServer).toBe(true))
  expect(result.discarded).toBeUndefined()
  expect(result.error).toBeUndefined()
  expect(result.bodyKind).toBe('sse')
  expect(result.sse?.stopped).toBe(true)
  expect(result.sse?.events.map(e => e.data)).toEqual(['first'])
  const networkEntry = httpConsole.read().entries.find(e => e.kind === 'network')
  expect(networkEntry?.level).toBe('log')
})

it('keeps interactive SSE streams alive past timeoutMs even without Accept header while enforcing timeoutMs when non-streaming', async () => {
  const origin = await server((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/event-stream' })
    res.write('data: ping\n\n')
    setTimeout(() => {
      res.write('data: pong\n\n')
      res.end()
    }, 180)
  })

  const postWithoutAccept = makePayload(origin, {
    transport: { timeoutMs: 80 },
  })
  postWithoutAccept.request.method = 'POST'
  postWithoutAccept.request.headers = []
  postWithoutAccept.request.bodyType = 'json'
  postWithoutAccept.request.body = '{"stream":true}'

  const interactive = await executeHttpRequest(
    postWithoutAccept,
    undefined,
    undefined,
    undefined,
    { onSse: () => {} },
  )
  expect(interactive.error).toBeUndefined()
  expect(interactive.sse?.events.map(e => e.data)).toEqual(['ping', 'pong'])

  const headless = await executeHttpRequest(
    makePayload(origin, { transport: { timeoutMs: 80 } }),
  )
  expect(headless.error).toContain('Timeout')
})

it('enforces maxResponseBytes on SSE streams and preserves partial events and history error on abrupt disconnect', async () => {
  const origin = await server((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/event-stream' })
    if (req.url === '/cap') {
      res.write('data: 12345\n\ndata: 6789012345\n\n')
      res.end()
      return
    }
    res.write('data: before-drop\n\n')
    setTimeout(() => {
      res.socket?.destroy()
    }, 40)
  })

  const capped = await executeHttpRequest(
    makePayload(`${origin}/cap`, { transport: { maxResponseBytes: 18, timeoutMs: 1000 } }),
    undefined,
    undefined,
    undefined,
    { onSse: () => {} },
  )
  expect(capped.truncated).toBe(true)
  expect(capped.sizeBytes).toBe(18)
  expect(capped.sse?.events.map(e => e.data)).toEqual(['12345'])

  const dropped = await executeHttpRequest(
    makePayload(`${origin}/drop`, { transport: { timeoutMs: 1000 } }),
    undefined,
    undefined,
    undefined,
    { onSse: () => {} },
  )
  expect(dropped.bodyKind).toBe('sse')
  expect(dropped.sse?.events.map(e => e.data)).toEqual(['before-drop'])
  expect(dropped.error).toBeTruthy()
  expect(state.historyEntries.at(-1)?.error).toBeTruthy()
})
