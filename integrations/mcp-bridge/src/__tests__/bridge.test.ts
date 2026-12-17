import type { AddressInfo } from 'node:net'
import { Buffer } from 'node:buffer'
import { execFile } from 'node:child_process'
import { accessSync, constants, existsSync, readFileSync } from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import process from 'node:process'
import { PassThrough } from 'node:stream'
import { promisify } from 'node:util'
import { afterEach, describe, expect, it } from 'vitest'
import { createMcpBridge } from '../bridge.js'
import { MAX_MESSAGE_BYTES } from '../config.js'
import { createSseParser, parseSseMessages } from '../sse.js'

const execFileAsync = promisify(execFile)

describe('parseSseMessages', () => {
  it('parses single, multi-line, CRLF, and multiple SSE events while ignoring comments', () => {
    const raw = [
      ': ping',
      'event: message',
      'id: 1',
      'data: {"jsonrpc":"2.0","id":1,"result":{"ok":true}}',
      '',
      'data: {"jsonrpc":"2.0",',
      'data: "id":2,"result":{"multi":true}}',
      '',
      'data:{"jsonrpc":"2.0","id":3,"result":{}}',
    ].join('\r\n')

    expect(parseSseMessages(raw)).toEqual([
      '{"jsonrpc":"2.0","id":1,"result":{"ok":true}}',
      '{"jsonrpc":"2.0",\n"id":2,"result":{"multi":true}}',
      '{"jsonrpc":"2.0","id":3,"result":{}}',
    ])
  })

  it('streams fragmented chunks incrementally via createSseParser', () => {
    const seen: string[] = []
    const parser = createSseParser(payload => seen.push(payload))
    parser.feed('data: {"a":1}\n')
    expect(seen).toEqual([])
    parser.feed('\n')
    expect(seen).toEqual(['{"a":1}'])
    parser.feed('data: {"b":')
    parser.feed('2}\n\n')
    expect(seen).toEqual(['{"a":1}', '{"b":2}'])
    parser.end()
  })
})

describe('createMcpBridge', () => {
  const servers: http.Server[] = []

  afterEach(async () => {
    await Promise.all(
      servers.splice(0).map(
        server => new Promise<void>(resolve => server.close(() => resolve())),
      ),
    )
  })

  async function startServer(
    handler: (
      req: http.IncomingMessage,
      body: string,
      res: http.ServerResponse,
    ) => void,
  ): Promise<URL> {
    const server = http.createServer((req, res) => {
      const chunks: Buffer[] = []
      req.on('data', chunk => chunks.push(chunk))
      req.on('end', () => {
        handler(req, Buffer.concat(chunks).toString('utf8'), res)
      })
    })
    servers.push(server)
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    const { port } = server.address() as AddressInfo
    return new URL(`http://127.0.0.1:${port}/mcp`)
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

  it('forwards JSON-RPC, propagates mcp-session-id and mcp-protocol-version, parses SSE, and handles id: 0', async () => {
    const seenAuth: (string | undefined)[] = []
    const seenSessions: (string | undefined)[] = []
    const seenProtocolVersions: (string | undefined)[] = []

    const url = await startServer((req, body, res) => {
      seenAuth.push(req.headers.authorization)
      seenSessions.push(
        typeof req.headers['mcp-session-id'] === 'string'
          ? req.headers['mcp-session-id']
          : undefined,
      )
      seenProtocolVersions.push(
        typeof req.headers['mcp-protocol-version'] === 'string'
          ? req.headers['mcp-protocol-version']
          : undefined,
      )
      const payload = JSON.parse(body) as { id?: number, method: string }
      if (payload.method === 'initialize') {
        res.writeHead(200, {
          'content-type': 'application/json',
          'mcp-session-id': 'sess-123',
        })
        res.end(JSON.stringify({ jsonrpc: '2.0', id: payload.id, result: { protocolVersion: '2025-06-18' } }))
        return
      }
      if (payload.method === 'notifications/initialized') {
        res.writeHead(202)
        res.end()
        return
      }
      if (payload.method === 'tools/list') {
        res.writeHead(200, { 'content-type': 'text/event-stream' })
        res.end(`event: message\ndata: {"jsonrpc":"2.0","id":${payload.id},"result":{"tools":["search"]}}\n\n`)
      }
    })

    const streams = createStreams()
    const bridge = createMcpBridge({
      url,
      token: 'super-secret-token',
      timeoutMs: 5_000,
      input: streams.input,
      output: streams.output,
      errorOutput: streams.errorOutput,
    })

    const running = bridge.run()
    const req1 = JSON.stringify({ jsonrpc: '2.0', id: 0, method: 'initialize', params: {} })
    const notif = JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })
    const req2 = JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} })

    streams.input.write(`${req1.slice(0, 15)}`)
    streams.input.write(`${req1.slice(15)}\n${notif}\n${req2}\n`)
    streams.input.end()
    await running

    const lines = streams.readStdout().trim().split('\n').map(line => JSON.parse(line))
    expect(lines).toEqual([
      { jsonrpc: '2.0', id: 0, result: { protocolVersion: '2025-06-18' } },
      { jsonrpc: '2.0', id: 2, result: { tools: ['search'] } },
    ])
    expect(seenAuth).toEqual([
      'Bearer super-secret-token',
      'Bearer super-secret-token',
      'Bearer super-secret-token',
    ])
    expect(seenSessions[0]).toBeUndefined()
    expect(seenSessions.slice(1)).toEqual(['sess-123', 'sess-123'])
    expect(seenProtocolVersions).toEqual([undefined, '2025-06-18', '2025-06-18'])
    expect(streams.readStderr()).toBe('')
  })

  it('streams SSE events incrementally before the response closes', async () => {
    let releaseSecondEvent!: () => void
    const secondEventReady = new Promise<void>((resolve) => {
      releaseSecondEvent = resolve
    })

    const url = await startServer((_req, _body, res) => {
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      res.write('event: message\ndata: {"jsonrpc":"2.0","method":"notifications/progress","params":{"p":1}}\n\n')
      void secondEventReady.then(() => {
        res.end('event: message\ndata: {"jsonrpc":"2.0","id":1,"result":{"done":true}}\n\n')
      })
    })

    const streams = createStreams()
    const firstChunkArrived = new Promise<void>((resolve) => {
      streams.output.once('data', () => resolve())
    })

    const bridge = createMcpBridge({
      url,
      token: 'tok',
      timeoutMs: 5_000,
      input: streams.input,
      output: streams.output,
      errorOutput: streams.errorOutput,
    })

    const running = bridge.run()
    streams.input.end(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call' })}\n`)

    await firstChunkArrived
    expect(JSON.parse(streams.readStdout().trim())).toEqual({
      jsonrpc: '2.0',
      method: 'notifications/progress',
      params: { p: 1 },
    })

    releaseSecondEvent()
    await running

    const messages = streams.readStdout().trim().split('\n').map(line => JSON.parse(line))
    expect(messages).toHaveLength(2)
    expect(messages[1]).toEqual({ jsonrpc: '2.0', id: 1, result: { done: true } })
  })

  it('passes through valid JSON-RPC error payloads on HTTP 400', async () => {
    const url = await startServer((_req, _body, res) => {
      res.writeHead(400, { 'content-type': 'application/json' })
      res.end(JSON.stringify({
        jsonrpc: '2.0',
        id: 5,
        error: { code: -32602, message: 'Invalid params: missing query' },
      }))
    })

    const streams = createStreams()
    const bridge = createMcpBridge({
      url,
      token: 'tok',
      timeoutMs: 5_000,
      input: streams.input,
      output: streams.output,
      errorOutput: streams.errorOutput,
    })

    const running = bridge.run()
    streams.input.end(`${JSON.stringify({ jsonrpc: '2.0', id: 5, method: 'tools/call' })}\n`)
    await running

    expect(JSON.parse(streams.readStdout().trim())).toEqual({
      jsonrpc: '2.0',
      id: 5,
      error: { code: -32602, message: 'Invalid params: missing query' },
    })
  })

  it.each([
    [401, 'HTTP 401'],
    [403, 'HTTP 403'],
    [413, 'HTTP 413'],
  ])('maps HTTP %i to JSON-RPC error without leaking token (including id: 0)', async (status, expectedText) => {
    const token = 'secret-never-leak-token'
    const url = await startServer((_req, _body, res) => {
      res.writeHead(status, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ message: 'error' }))
    })

    const streams = createStreams()
    const bridge = createMcpBridge({
      url,
      token,
      timeoutMs: 5_000,
      input: streams.input,
      output: streams.output,
      errorOutput: streams.errorOutput,
    })

    const running = bridge.run()
    streams.input.end(`${JSON.stringify({ jsonrpc: '2.0', id: 0, method: 'tools/list' })}\n`)
    await running

    const stdout = streams.readStdout()
    const stderr = streams.readStderr()
    expect(stdout).not.toContain(token)
    expect(stderr).not.toContain(token)
    expect(stderr).toContain(expectedText)

    const response = JSON.parse(stdout.trim())
    expect(response).toMatchObject({
      jsonrpc: '2.0',
      id: 0,
      error: { code: -32000 },
    })
    expect(response.error.message).toContain(expectedText)
  })

  it('returns batch error array for JSON-RPC batch requests on HTTP 401', async () => {
    const url = await startServer((_req, _body, res) => {
      res.writeHead(401, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ message: 'Unauthorized' }))
    })

    const streams = createStreams()
    const bridge = createMcpBridge({
      url,
      token: 'bad-token',
      timeoutMs: 5_000,
      input: streams.input,
      output: streams.output,
      errorOutput: streams.errorOutput,
    })

    const running = bridge.run()
    streams.input.end(`${JSON.stringify([
      { jsonrpc: '2.0', id: 1, method: 'tools/list' },
      { jsonrpc: '2.0', method: 'notifications/ping' },
      { jsonrpc: '2.0', id: 'two', method: 'search' },
    ])}\n`)
    await running

    const response = JSON.parse(streams.readStdout().trim())
    expect(response).toHaveLength(2)
    expect(response[0]).toMatchObject({ jsonrpc: '2.0', id: 1, error: { code: -32000 } })
    expect(response[1]).toMatchObject({ jsonrpc: '2.0', id: 'two', error: { code: -32000 } })
  })

  it('rejects HTTP redirects without forwarding the token', async () => {
    const token = 'secret-redirect-token'
    let redirectTargetHit = false
    const targetUrl = await startServer((_req, _body, res) => {
      redirectTargetHit = true
      res.writeHead(200)
      res.end('{}')
    })
    const url = await startServer((_req, _body, res) => {
      res.writeHead(302, { location: targetUrl.toString() })
      res.end()
    })

    const streams = createStreams()
    const bridge = createMcpBridge({
      url,
      token,
      timeoutMs: 5_000,
      input: streams.input,
      output: streams.output,
      errorOutput: streams.errorOutput,
    })

    const running = bridge.run()
    streams.input.end(`${JSON.stringify({ jsonrpc: '2.0', id: 7, method: 'tools/list' })}\n`)
    await running

    expect(redirectTargetHit).toBe(false)
    expect(streams.readStdout()).not.toContain(token)
    expect(streams.readStderr()).not.toContain(token)
    const response = JSON.parse(streams.readStdout().trim())
    expect(response).toMatchObject({
      jsonrpc: '2.0',
      id: 7,
      error: { code: -32000 },
    })
    expect(response.error.message).toMatch(/redirect/i)
  })

  it('reports connection refused clearly when desktop app is not listening', async () => {
    const server = http.createServer()
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    const { port } = server.address() as AddressInfo
    await new Promise<void>(resolve => server.close(() => resolve()))

    const streams = createStreams()
    const bridge = createMcpBridge({
      url: new URL(`http://127.0.0.1:${port}/mcp`),
      token: 'tok',
      timeoutMs: 5_000,
      input: streams.input,
      output: streams.output,
      errorOutput: streams.errorOutput,
    })

    const running = bridge.run()
    streams.input.end(`${JSON.stringify({ jsonrpc: '2.0', id: 9, method: 'tools/list' })}\n`)
    await running

    const response = JSON.parse(streams.readStdout().trim())
    expect(response).toMatchObject({
      jsonrpc: '2.0',
      id: 9,
      error: { code: -32000 },
    })
    expect(response.error.message).toMatch(/massCode desktop app is running/i)
  })

  it('aborts and returns -32000 when a request exceeds timeoutMs', async () => {
    let serverRes: http.ServerResponse | null = null
    const url = await startServer((_req, _body, res) => {
      serverRes = res
    })

    const streams = createStreams()
    const bridge = createMcpBridge({
      url,
      token: 'tok',
      timeoutMs: 50,
      input: streams.input,
      output: streams.output,
      errorOutput: streams.errorOutput,
    })

    const running = bridge.run()
    streams.input.end(`${JSON.stringify({ jsonrpc: '2.0', id: 15, method: 'tools/list' })}\n`)
    await running
    serverRes?.destroy()

    const response = JSON.parse(streams.readStdout().trim())
    expect(response).toMatchObject({
      jsonrpc: '2.0',
      id: 15,
      error: { code: -32000 },
    })
    expect(response.error.message).toMatch(/timed out/i)
  })

  it('closes cleanly during an in-flight request without emitting spurious errors', async () => {
    let serverRes: http.ServerResponse | null = null
    let markRequestArrived!: () => void
    const requestArrived = new Promise<void>((resolve) => {
      markRequestArrived = resolve
    })

    const url = await startServer((_req, _body, res) => {
      serverRes = res
      markRequestArrived()
    })

    const streams = createStreams()
    const bridge = createMcpBridge({
      url,
      token: 'tok',
      timeoutMs: 5_000,
      input: streams.input,
      output: streams.output,
      errorOutput: streams.errorOutput,
    })

    const running = bridge.run()
    streams.input.write(`${JSON.stringify({ jsonrpc: '2.0', id: 16, method: 'tools/list' })}\n`)
    await requestArrived

    bridge.close()
    await running
    serverRes?.destroy()

    expect(streams.readStdout()).toBe('')
    expect(streams.readStderr()).toBe('')
  })

  it('returns -32700 on invalid JSON and -32600 on lines exceeding 2 MiB', async () => {
    const url = await startServer((_req, _body, res) => {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ jsonrpc: '2.0', id: 10, result: { ok: true } }))
    })

    const streams = createStreams()
    const bridge = createMcpBridge({
      url,
      token: 'tok',
      timeoutMs: 5_000,
      input: streams.input,
      output: streams.output,
      errorOutput: streams.errorOutput,
    })

    const running = bridge.run()
    const oversized = JSON.stringify({
      jsonrpc: '2.0',
      id: 11,
      method: 'tools/call',
      params: { text: 'x'.repeat(MAX_MESSAGE_BYTES) },
    })
    streams.input.write('{bad json\n')
    streams.input.write(`${oversized}\n`)
    streams.input.end(`${JSON.stringify({ jsonrpc: '2.0', id: 10, method: 'ping' })}\n`)
    await running

    const messages = streams.readStdout().trim().split('\n').map(line => JSON.parse(line))
    expect(messages[0]).toMatchObject({ jsonrpc: '2.0', id: null, error: { code: -32700 } })
    expect(messages[1]).toMatchObject({ jsonrpc: '2.0', id: null, error: { code: -32600 } })
    expect(messages[2]).toEqual({ jsonrpc: '2.0', id: 10, result: { ok: true } })
  })
})

describe('built CLI smoke check', () => {
  it('prints help and version from executable dist/cli.js', async () => {
    const cliPath = path.resolve(process.cwd(), 'integrations/mcp-bridge/dist/cli.js')
    expect(existsSync(cliPath), 'Run pnpm integrations:mcp-bridge:build before running tests').toBe(true)
    if (process.platform !== 'win32') {
      expect(() => accessSync(cliPath, constants.X_OK)).not.toThrow()
    }
    const help = await execFileAsync('node', [cliPath, '--help'])
    expect(help.stdout).toContain('MASSCODE_INTEGRATION_TOKEN')
    const pkgPath = path.resolve(process.cwd(), 'integrations/mcp-bridge/package.json')
    const { version: expectedVersion } = JSON.parse(readFileSync(pkgPath, 'utf8')) as { version: string }
    const version = await execFileAsync('node', [cliPath, '--version'])
    expect(version.stdout.trim()).toBe(expectedVersion)
  })
})
