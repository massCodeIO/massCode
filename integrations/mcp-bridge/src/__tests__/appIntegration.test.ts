import { PassThrough } from 'node:stream'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createApiApp } from '../../../../src/main/api/app'
import { createMcpBridge } from '../bridge.js'

const context = vi.hoisted(() => ({
  enabled: true,
  allowEdits: true,
  send: vi.fn(),
  snippets: {
    getSnippets: vi.fn(),
    getSnippetsAsync: vi.fn(),
    getSnippetById: vi.fn(),
    createSnippet: vi.fn(),
    createSnippetContent: vi.fn(),
  },
  requests: {
    getRequests: vi.fn(() => []),
    getRequestById: vi.fn(),
    updateRequest: vi.fn(),
  },
  folders: {
    getFolders: vi.fn(),
    createFolder: vi.fn(),
    updateFolder: vi.fn(),
    deleteFolder: vi.fn(),
  },
  notes: {
    getNotes: vi.fn(),
    getNotesAsync: vi.fn(),
    getNoteById: vi.fn(),
    createNote: vi.fn(),
    updateNoteContent: vi.fn(),
  },
}))

vi.mock('electron', () => ({
  app: {},
  BrowserWindow: {
    getAllWindows: () => [{ webContents: { send: context.send } }],
  },
}))
vi.mock('../../../../src/main/store', () => ({
  store: {
    preferences: {
      get: (key: string) =>
        key === 'api.mcp.enabled'
          ? context.enabled
          : key === 'api.mcp.allowEdits' && context.allowEdits,
    },
  },
}))
vi.mock('../../../../src/main/api/integrations/auth', () => ({
  isIntegrationTokenAuthorized: (header: string) =>
    header === 'Bearer integration-token',
}))
vi.mock('../../../../src/main/storage', () => ({
  useStorage: () => ({ snippets: context.snippets, folders: context.folders }),
  useNotesStorage: () => ({ notes: context.notes, folders: context.folders }),
  useHttpStorage: () => ({ requests: context.requests }),
}))

function createBridgeFetch(port: number) {
  const app = createApiApp({
    port,
    sessionToken: 'session',
    version: 'test',
  })

  const bridgeFetch: typeof fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
    const headers = new Headers(init?.headers)
    headers.set('host', `127.0.0.1:${port}`)
    return app.handle(
      new Request(url, {
        method: init?.method ?? 'POST',
        headers,
        body: init?.body,
        signal: init?.signal,
      }),
    )
  }

  return bridgeFetch
}

function createStreams() {
  const input = new PassThrough()
  const outputChunks: string[] = []
  const errorChunks: string[] = []
  const output = new PassThrough()
  const errorOutput = new PassThrough()
  output.on('data', chunk => outputChunks.push(chunk.toString('utf8')))
  errorOutput.on('data', chunk => errorChunks.push(chunk.toString('utf8')))
  return {
    input,
    output,
    errorOutput,
    readStdout: () => outputChunks.join(''),
    readStderr: () => errorChunks.join(''),
  }
}

beforeEach(() => {
  vi.resetAllMocks()
  context.enabled = true
  context.allowEdits = true
  context.snippets.getSnippetsAsync.mockResolvedValue([
    {
      id: 1,
      name: 'Auth Helper',
      description: null,
      tags: [],
      folder: null,
      isFavorites: 0,
      isDeleted: 0,
      createdAt: 1,
      updatedAt: 10,
      contents: [{ id: 1, label: 'main', language: 'typescript', value: 'export const ok = true' }],
    },
  ])
  context.notes.getNotesAsync.mockResolvedValue([])
  context.requests.getRequests.mockReturnValue([])
})

describe('createMcpBridge integration with createApiApp', () => {
  it('completes initialize, notifications/initialized, tools/list (24 tools), and search', async () => {
    const streams = createStreams()
    const bridge = createMcpBridge({
      url: new URL('http://127.0.0.1:4321/mcp'),
      token: 'integration-token',
      timeoutMs: 5_000,
      input: streams.input,
      output: streams.output,
      errorOutput: streams.errorOutput,
      fetchImpl: createBridgeFetch(4321),
    })

    const running = bridge.run()
    streams.input.write(`${JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-03-26',
        capabilities: {},
        clientInfo: { name: 'bridge-test', version: '0.1.0' },
      },
    })}\n`)
    streams.input.write(`${JSON.stringify({
      jsonrpc: '2.0',
      method: 'notifications/initialized',
    })}\n`)
    streams.input.write(`${JSON.stringify({
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/list',
      params: {},
    })}\n`)
    streams.input.write(`${JSON.stringify({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'search', arguments: { query: 'Auth' } },
    })}\n`)
    streams.input.end()
    await running

    const messages = streams.readStdout().trim().split('\n').map(line => JSON.parse(line))
    expect(messages).toHaveLength(3)
    expect(messages[0]).toMatchObject({
      jsonrpc: '2.0',
      id: 1,
      result: { serverInfo: { name: 'massCode', version: 'test' } },
    })
    expect(messages[1].result.tools).toHaveLength(24)

    const searchResult = JSON.parse(messages[2].result.content[0].text)
    expect(searchResult.items).toMatchObject([{ type: 'snippet', id: 1, name: 'Auth Helper' }])
    expect(streams.readStderr()).toBe('')
  })

  it('handles 401 unauthorized, 403 disabled MCP, and 400 invalid JSON-RPC from createApiApp', async () => {
    const fetchImpl = createBridgeFetch(4321)

    // 401 invalid token
    {
      const streams = createStreams()
      const bridge = createMcpBridge({
        url: new URL('http://127.0.0.1:4321/mcp'),
        token: 'wrong-token',
        timeoutMs: 5_000,
        input: streams.input,
        output: streams.output,
        errorOutput: streams.errorOutput,
        fetchImpl,
      })
      const running = bridge.run()
      streams.input.end(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' })}\n`)
      await running
      expect(JSON.parse(streams.readStdout().trim())).toMatchObject({
        jsonrpc: '2.0',
        id: 1,
        error: { code: -32000 },
      })
      expect(streams.readStderr()).toContain('HTTP 401')
    }

    // 403 MCP disabled
    {
      context.enabled = false
      const streams = createStreams()
      const bridge = createMcpBridge({
        url: new URL('http://127.0.0.1:4321/mcp'),
        token: 'integration-token',
        timeoutMs: 5_000,
        input: streams.input,
        output: streams.output,
        errorOutput: streams.errorOutput,
        fetchImpl,
      })
      const running = bridge.run()
      streams.input.end(`${JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' })}\n`)
      await running
      expect(JSON.parse(streams.readStdout().trim())).toMatchObject({
        jsonrpc: '2.0',
        id: 2,
        error: { code: -32000 },
      })
      expect(streams.readStderr()).toContain('HTTP 403')
    }

    // 400 invalid request forwarded from @modelcontextprotocol/server
    {
      context.enabled = true
      const streams = createStreams()
      const bridge = createMcpBridge({
        url: new URL('http://127.0.0.1:4321/mcp'),
        token: 'integration-token',
        timeoutMs: 5_000,
        input: streams.input,
        output: streams.output,
        errorOutput: streams.errorOutput,
        fetchImpl,
      })
      const running = bridge.run()
      streams.input.end(`${JSON.stringify({ jsonrpc: '2.0', id: 3 })}\n`)
      await running
      const response = JSON.parse(streams.readStdout().trim())
      expect(response).toMatchObject({
        jsonrpc: '2.0',
        error: { code: expect.any(Number) },
      })
    }
  })
})
