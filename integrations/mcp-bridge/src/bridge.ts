import type { Readable, Writable } from 'node:stream'
import { Buffer } from 'node:buffer'
import { StringDecoder } from 'node:string_decoder'
import { MAX_MESSAGE_BYTES } from './config.js'
import { createSseParser, parseSseMessages } from './sse.js'

export const MAX_RESPONSE_BYTES = 4 * 1024 * 1024

export interface McpBridgeOptions {
  url: URL
  token: string
  timeoutMs: number
  input: Readable
  output: Writable
  errorOutput: Writable
  fetchImpl?: typeof fetch
}

export interface McpBridge {
  run: () => Promise<void>
  close: () => void
}

type JsonRpcId = string | number | null

interface RequestIdTarget {
  isBatch: boolean
  ids: JsonRpcId[]
}

function writeStreamLine(stream: Writable, line: string): void {
  if (!stream.destroyed && !stream.writableEnded) {
    stream.write(line)
  }
}

function writeDiagnostic(errorOutput: Writable, message: string): void {
  writeStreamLine(errorOutput, `[masscode-mcp] ${message}\n`)
}

function writeJsonRpcError(
  output: Writable,
  id: JsonRpcId,
  code: number,
  message: string,
): void {
  writeStreamLine(
    output,
    `${JSON.stringify({
      jsonrpc: '2.0',
      id,
      error: { code, message },
    })}\n`,
  )
}

function writeTransportErrorResponse(
  output: Writable,
  target: RequestIdTarget,
  code: number,
  message: string,
): void {
  if (target.ids.length === 0) {
    return
  }
  if (!target.isBatch) {
    writeJsonRpcError(output, target.ids[0], code, message)
    return
  }
  const batchErrors = target.ids.map(id => ({
    jsonrpc: '2.0',
    id,
    error: { code, message },
  }))
  writeStreamLine(output, `${JSON.stringify(batchErrors)}\n`)
}

function normalizeJsonLine(payload: string): string {
  const trimmed = payload.trim()
  if (!trimmed) {
    return ''
  }
  try {
    return JSON.stringify(JSON.parse(trimmed))
  }
  catch {
    return trimmed.replace(/\r?\n/g, ' ')
  }
}

function extractSingleRequestId(item: unknown): JsonRpcId | undefined {
  if (
    item !== null
    && typeof item === 'object'
    && !Array.isArray(item)
    && 'id' in item
  ) {
    const id = (item as { id?: unknown }).id
    if (typeof id === 'string' || typeof id === 'number' || id === null) {
      return id
    }
  }
  return undefined
}

function extractRequestIds(parsed: unknown): RequestIdTarget {
  if (Array.isArray(parsed)) {
    const ids: JsonRpcId[] = []
    for (const item of parsed) {
      const id = extractSingleRequestId(item)
      if (id !== undefined) {
        ids.push(id)
      }
    }
    return { isBatch: true, ids }
  }

  const id = extractSingleRequestId(parsed)
  return {
    isBatch: false,
    ids: id !== undefined ? [id] : [],
  }
}

function isInitializeObject(item: unknown): boolean {
  return (
    item !== null
    && typeof item === 'object'
    && !Array.isArray(item)
    && (item as { method?: unknown }).method === 'initialize'
  )
}

function isInitializeMessage(parsed: unknown): boolean {
  if (Array.isArray(parsed)) {
    return parsed.some(isInitializeObject)
  }
  return isInitializeObject(parsed)
}

function extractProtocolVersionFromObject(item: unknown): string | null {
  if (item === null || typeof item !== 'object' || Array.isArray(item)) {
    return null
  }
  const result = (item as { result?: unknown }).result
  if (result === null || typeof result !== 'object' || Array.isArray(result)) {
    return null
  }
  const protocolVersion = (result as { protocolVersion?: unknown }).protocolVersion
  return typeof protocolVersion === 'string' && protocolVersion.trim()
    ? protocolVersion.trim()
    : null
}

function extractProtocolVersion(payload: unknown): string | null {
  if (Array.isArray(payload)) {
    for (const item of payload) {
      const version = extractProtocolVersionFromObject(item)
      if (version) {
        return version
      }
    }
    return null
  }
  return extractProtocolVersionFromObject(payload)
}

function isSingleJsonRpcError(item: unknown): boolean {
  if (item === null || typeof item !== 'object' || Array.isArray(item)) {
    return false
  }
  const obj = item as { jsonrpc?: unknown, error?: unknown }
  if (obj.jsonrpc !== '2.0' || obj.error === null || typeof obj.error !== 'object' || Array.isArray(obj.error)) {
    return false
  }
  const err = obj.error as { code?: unknown, message?: unknown }
  return typeof err.code === 'number' && typeof err.message === 'string'
}

function isJsonRpcErrorPayload(payload: unknown): boolean {
  if (Array.isArray(payload)) {
    return payload.length > 0 && payload.some(isSingleJsonRpcError)
  }
  return isSingleJsonRpcError(payload)
}

function getErrorCode(error: unknown): string | undefined {
  if (error !== null && typeof error === 'object') {
    if ('code' in error && typeof error.code === 'string') {
      return error.code
    }
    if ('cause' in error) {
      return getErrorCode(error.cause)
    }
  }
  return undefined
}

function getErrorText(error: unknown): string {
  const parts: string[] = []
  let current: unknown = error
  let depth = 0
  while (current !== null && typeof current === 'object' && depth < 4) {
    if ('message' in current && typeof current.message === 'string') {
      parts.push(current.message)
    }
    current = 'cause' in current ? current.cause : null
    depth++
  }
  return parts.join(': ')
}

function formatHttpError(status: number): string {
  if (status === 401) {
    return 'massCode rejected the integration token (HTTP 401). Enable API integrations in Preferences -> API and check MASSCODE_INTEGRATION_TOKEN.'
  }
  if (status === 403) {
    return 'massCode MCP access is disabled or blocked (HTTP 403). Enable MCP access in Preferences -> API.'
  }
  if (status === 413) {
    return 'Request exceeds the massCode 2 MiB MCP payload limit (HTTP 413).'
  }
  return `massCode MCP server returned HTTP ${status}.`
}

function formatTransportError(
  error: unknown,
  origin: string,
  timeoutMs: number,
): string {
  const code = getErrorCode(error)
  const text = getErrorText(error)

  if (text.includes('RESPONSE_TOO_LARGE')) {
    return 'Response from massCode MCP server exceeds the 4 MiB bridge limit.'
  }

  if (
    (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError'))
    || code === 'UND_ERR_HEADERS_TIMEOUT'
    || code === 'UND_ERR_BODY_TIMEOUT'
  ) {
    return `Timed out waiting for massCode MCP server at ${origin} after ${timeoutMs}ms.`
  }

  if (code === 'ECONNREFUSED') {
    return `Cannot reach massCode at ${origin}. Make sure the massCode desktop app is running with MCP access enabled.`
  }

  if (/redirect/i.test(text)) {
    return `Refused HTTP redirect from ${origin}. massCode MCP bridge only connects directly to localhost.`
  }

  const safeMessage = text || 'Unknown transport error'
  return `Failed to reach massCode at ${origin}: ${safeMessage}`
}

async function readLimitedText(response: Response, maxBytes: number): Promise<string> {
  if (!response.body) {
    const text = await response.text()
    if (Buffer.byteLength(text, 'utf8') > maxBytes) {
      throw new Error('RESPONSE_TOO_LARGE')
    }
    return text
  }

  const reader = response.body.getReader()
  const decoder = new StringDecoder('utf8')
  let totalBytes = 0
  let result = ''

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) {
        break
      }
      totalBytes += value.byteLength
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => {})
        throw new Error('RESPONSE_TOO_LARGE')
      }
      result += decoder.write(value)
    }
    result += decoder.end()
    return result
  }
  finally {
    reader.releaseLock()
  }
}

/**
 * Creates a stdio-to-loopback HTTP bridge forwarding NDJSON JSON-RPC messages.
 */
export function createMcpBridge(options: McpBridgeOptions): McpBridge {
  const {
    url,
    token,
    timeoutMs,
    input,
    output,
    errorOutput,
    fetchImpl = fetch,
  } = options

  const shutdownController = new AbortController()
  const inFlight = new Set<Promise<void>>()
  let initPromise: Promise<void> | null = null
  let sessionId: string | null = null
  let negotiatedProtocolVersion: string | null = null
  let closed = false

  const close = () => {
    if (closed) {
      return
    }
    closed = true
    shutdownController.abort()
    input.destroy()
  }

  const maybeUpdateProtocolVersion = (rawJson: string, isInit: boolean) => {
    if (!isInit) {
      return
    }
    try {
      const parsed = JSON.parse(rawJson) as unknown
      const version = extractProtocolVersion(parsed)
      if (version) {
        negotiatedProtocolVersion = version
      }
    }
    catch {
      // Non-JSON payload handled separately.
    }
  }

  const emitJsonOrSseLine = (rawPayload: string, isInit: boolean) => {
    const normalized = normalizeJsonLine(rawPayload)
    if (!normalized) {
      return
    }
    maybeUpdateProtocolVersion(normalized, isInit)
    writeStreamLine(output, `${normalized}\n`)
  }

  const forwardParsed = async (parsed: unknown, line: string, isInit: boolean) => {
    const target = extractRequestIds(parsed)
    const requestController = new AbortController()
    const onShutdown = () => requestController.abort()
    shutdownController.signal.addEventListener('abort', onShutdown, { once: true })

    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      requestController.abort()
    }, timeoutMs)

    try {
      const headers: Record<string, string> = {
        'accept': 'application/json, text/event-stream',
        'authorization': `Bearer ${token}`,
        'content-type': 'application/json',
      }
      if (sessionId) {
        headers['mcp-session-id'] = sessionId
      }
      if (!isInit && negotiatedProtocolVersion) {
        headers['mcp-protocol-version'] = negotiatedProtocolVersion
      }

      const response = await fetchImpl(url.toString(), {
        method: 'POST',
        headers,
        body: line,
        redirect: 'error',
        signal: requestController.signal,
      })

      const returnedSessionId = response.headers.get('mcp-session-id')
      if (returnedSessionId) {
        sessionId = returnedSessionId
      }

      if (response.status === 202) {
        return
      }

      const contentType = (response.headers.get('content-type') ?? '').toLowerCase()

      if (!response.ok) {
        const message = formatHttpError(response.status)
        if (response.status !== 401 && response.status !== 403 && response.status !== 413 && contentType.includes('application/json')) {
          try {
            const errorBody = await readLimitedText(response, MAX_RESPONSE_BYTES)
            const trimmedError = errorBody.trim()
            if (trimmedError) {
              const parsedError = JSON.parse(trimmedError) as unknown
              if (isJsonRpcErrorPayload(parsedError)) {
                writeDiagnostic(errorOutput, message)
                if (target.ids.length > 0) {
                  writeStreamLine(output, `${JSON.stringify(parsedError)}\n`)
                }
                return
              }
            }
          }
          catch {
            // Fall through to generic HTTP error message.
          }
        }

        writeDiagnostic(errorOutput, message)
        writeTransportErrorResponse(output, target, -32000, message)
        return
      }

      if (contentType.includes('text/event-stream')) {
        if (!response.body) {
          const body = await readLimitedText(response, MAX_RESPONSE_BYTES)
          for (const eventPayload of parseSseMessages(body)) {
            emitJsonOrSseLine(eventPayload, isInit)
          }
          return
        }

        const reader = response.body.getReader()
        const decoder = new StringDecoder('utf8')
        const sseParser = createSseParser((eventPayload) => {
          emitJsonOrSseLine(eventPayload, isInit)
        })
        let totalBytes = 0

        try {
          while (true) {
            const { done, value } = await reader.read()
            if (done) {
              break
            }
            totalBytes += value.byteLength
            if (totalBytes > MAX_RESPONSE_BYTES) {
              await reader.cancel().catch(() => {})
              throw new Error('RESPONSE_TOO_LARGE')
            }
            sseParser.feed(decoder.write(value))
          }
          const trailing = decoder.end()
          if (trailing) {
            sseParser.feed(trailing)
          }
          sseParser.end()
        }
        finally {
          reader.releaseLock()
        }
        return
      }

      const body = await readLimitedText(response, MAX_RESPONSE_BYTES)
      emitJsonOrSseLine(body, isInit)
    }
    catch (error) {
      if (shutdownController.signal.aborted && !timedOut) {
        return
      }
      const message = timedOut
        ? `Timed out waiting for massCode MCP server at ${url.origin} after ${timeoutMs}ms.`
        : formatTransportError(error, url.origin, timeoutMs)
      writeDiagnostic(errorOutput, message)
      writeTransportErrorResponse(output, target, -32000, message)
    }
    finally {
      clearTimeout(timer)
      shutdownController.signal.removeEventListener('abort', onShutdown)
    }
  }

  const enqueueLine = (rawLine: string) => {
    const line = rawLine.trim()
    if (!line) {
      return
    }

    let parsed: unknown
    try {
      parsed = JSON.parse(line)
    }
    catch {
      writeDiagnostic(errorOutput, 'Invalid JSON received on stdin.')
      writeJsonRpcError(output, null, -32700, 'Invalid JSON received on stdin')
      return
    }

    const isInit = isInitializeMessage(parsed)
    const waitForInit = isInit ? null : initPromise

    const task = (async () => {
      if (waitForInit) {
        await waitForInit
      }
      await forwardParsed(parsed, line, isInit)
    })().finally(() => {
      inFlight.delete(task)
    })

    if (isInit) {
      initPromise = task
    }
    inFlight.add(task)
  }

  const handleOversizedLine = () => {
    const message = 'Request exceeds the massCode 2 MiB MCP payload limit.'
    writeDiagnostic(errorOutput, message)
    writeJsonRpcError(output, null, -32600, message)
  }

  const run = async () => {
    const decoder = new StringDecoder('utf8')
    let buffer = ''
    let bufferBytes = 0
    let discardingOversized = false

    const appendText = (chunkText: string) => {
      let start = 0
      while (start < chunkText.length) {
        const newlineIndex = chunkText.indexOf('\n', start)
        if (newlineIndex === -1) {
          const tail = chunkText.slice(start)
          if (!discardingOversized) {
            const tailBytes = Buffer.byteLength(tail, 'utf8')
            if (bufferBytes + tailBytes > MAX_MESSAGE_BYTES) {
              buffer = ''
              bufferBytes = 0
              discardingOversized = true
            }
            else {
              buffer += tail
              bufferBytes += tailBytes
            }
          }
          break
        }

        const segment = chunkText.slice(start, newlineIndex).replace(/\r$/, '')
        if (discardingOversized) {
          handleOversizedLine()
          discardingOversized = false
          buffer = ''
          bufferBytes = 0
        }
        else {
          const segmentBytes = Buffer.byteLength(segment, 'utf8')
          if (bufferBytes + segmentBytes > MAX_MESSAGE_BYTES) {
            handleOversizedLine()
            buffer = ''
            bufferBytes = 0
          }
          else {
            const completeLine = buffer + segment
            buffer = ''
            bufferBytes = 0
            if (completeLine.trim()) {
              enqueueLine(completeLine)
            }
          }
        }
        start = newlineIndex + 1
      }
    }

    try {
      for await (const chunk of input) {
        if (closed) {
          break
        }
        const text = typeof chunk === 'string' ? chunk : decoder.write(chunk)
        appendText(text)
      }

      if (!closed) {
        const remaining = decoder.end()
        if (remaining) {
          appendText(remaining)
        }
        if (discardingOversized) {
          handleOversizedLine()
        }
        else if (buffer.trim()) {
          enqueueLine(buffer.replace(/\r$/, ''))
        }
      }
    }
    catch (error) {
      if (!closed) {
        writeDiagnostic(errorOutput, `Failed reading stdin: ${getErrorText(error) || 'Unknown error'}`)
      }
    }

    await Promise.allSettled(inFlight)
  }

  return { run, close }
}
