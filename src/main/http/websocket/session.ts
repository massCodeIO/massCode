import type {
  WsConnect,
  WsMessage,
  WsView,
} from '../../../shared/httpWebSocket'
import { Buffer } from 'node:buffer'
import WebSocket from 'ws'
import {
  applyHttpApiKey,
  normalizeHttpAwsSigV4Config,
  normalizeHttpOAuth2Config,
  normalizeOAuth2TokenVariable,
} from '../../../shared/httpAuth'
import {
  applyHttpCollection,
  collectionVariables,
} from '../../../shared/httpCollection'
import {
  interpolateHttpVariables,
  maskHttpSecretVariables,
} from '../../../shared/httpVariables'
import {
  WS_LOG_LIMIT,
  WS_MESSAGE_LIMIT,
  WS_PREVIEW_LIMIT,
} from '../../../shared/httpWebSocket'
import { useHttpStorage } from '../../storage'
import { getVaultPath } from '../../storage/providers/markdown/runtime/paths'
import { resolveHttpCollection } from '../collection'
import { createHistorySnapshot } from '../historySnapshot'
import { collectAwsSigV4Secrets, signAwsSigV4 } from '../runtime/awsSigV4'
import { applyAuth, resolveEnvironment } from '../runtime/execute'
import { getHttpSession, isHttpSessionCurrent } from '../runtime/session'

interface Connection {
  socket: WebSocket
  view: WsView
  variables: Record<string, string>
  maskedVariables: Record<string, string>
  aiRedaction: {
    url: string
    headers: { key: string, value: string }[]
    secrets: string[]
  }
  current: () => boolean
  timer?: ReturnType<typeof setInterval>
  closeTimer?: ReturnType<typeof setTimeout>
}
const connections = new Map<number, Connection>()

function owned(owner: number, id: string) {
  const connection = connections.get(owner)
  if (!connection || connection.view.connectionId !== id)
    throw new Error('WS_UNAVAILABLE')
  return connection
}

function release(connection: Connection) {
  clearInterval(connection.timer)
  clearTimeout(connection.closeTimer)
  connection.variables = {}
  connection.maskedVariables = {}
}

function checkContext(connection: Connection) {
  if (connection.current())
    return true
  connection.view.error = 'contextChanged'
  connection.view.state = 'closed'
  release(connection)
  connection.socket.terminate()
  return false
}

function append(
  connection: Connection,
  direction: WsMessage['direction'],
  data: Buffer,
  binary: boolean,
  display?: string,
) {
  const text
    = display
      ?? (binary
        ? data.subarray(0, WS_PREVIEW_LIMIT).toString('base64')
        : data.toString('utf8'))
  connection.view.messages.push({
    id: ++connection.view.lastId,
    time: Date.now(),
    direction,
    kind: binary ? 'binary' : 'text',
    bytes: data.length,
    text: text.slice(0, WS_PREVIEW_LIMIT),
    truncated: data.length > WS_PREVIEW_LIMIT || text.length > WS_PREVIEW_LIMIT,
  })
  if (connection.view.messages.length > WS_LOG_LIMIT) {
    connection.view.messages.shift()
    connection.view.dropped++
  }
}

export function connectWebSocket(owner: number, input: WsConnect): WsView {
  const storage = useHttpStorage()
  const saved = storage.requests.getRequestById(input.requestId)
  if (!saved || saved.isDeleted || saved.pendingCloudDownload)
    throw new Error('WS_UNAVAILABLE')
  if (storage.environments.getActiveEnvironmentId() !== input.environmentId)
    throw new Error('WS_CONTEXT_CHANGED')
  const vault = getVaultPath()
  const session = getHttpSession(vault, input.environmentId)
  const config = resolveHttpCollection(saved.folderId)?.config
  input = applyHttpCollection(input, config)
  const environment = resolveEnvironment(input.environmentId)
  const variables = {
    ...collectionVariables(config),
    ...environment.variables,
    ...session.variables,
  }
  const maskedVariables = {
    ...collectionVariables(config),
    ...environment.maskedVariables,
    ...maskHttpSecretVariables(session.variables, session.names),
  }
  const interpolate = (value: string) =>
    interpolateHttpVariables(value, variables)
  const awsSigV4Config
    = input.auth.type === 'awssigv4'
      ? (() => {
          const normalized = normalizeHttpAwsSigV4Config(input.auth.awsSigV4)
          return {
            accessKeyId: interpolate(normalized.accessKeyId),
            secretAccessKey: interpolate(normalized.secretAccessKey),
            region: interpolate(normalized.region),
            service: interpolate(normalized.service),
            ...(normalized.sessionToken !== undefined
              ? { sessionToken: interpolate(normalized.sessionToken) }
              : {}),
          }
        })()
      : undefined
  const aiSecrets = [
    ...environment.secretValues,
    ...Object.values(session.variables),
    ...['token', 'password', 'value', 'username'].map(key =>
      interpolate((input.auth as unknown as Record<string, string>)[key] ?? ''),
    ),
    ...(input.auth.type === 'oauth2' && input.auth.oauth2?.clientSecret
      ? [interpolate(input.auth.oauth2.clientSecret)]
      : []),
    ...collectAwsSigV4Secrets(awsSigV4Config),
  ].filter(Boolean)
  input = applyHttpApiKey(input, variables)
  let url: URL
  let headers: Record<string, string>
  try {
    url = new URL(interpolate(input.url))
    if (
      !['ws:', 'wss:'].includes(url.protocol)
      || url.username
      || url.password
      || url.hash
    ) {
      throw new Error('invalid')
    }
    if (input.query.length)
      url.search = ''
    for (const q of input.query) {
      if (q.enabled !== false && q.key)
        url.searchParams.append(interpolate(q.key), interpolate(q.value))
    }
    const auth = input.auth.type === 'oauth2'
      ? (() => {
          const normalized = normalizeHttpOAuth2Config(input.auth.oauth2)
          const oauth2 = {
            ...normalized,
            headerPrefix:
              normalized.headerPrefix !== undefined
                ? interpolate(normalized.headerPrefix)
                : normalized.headerPrefix,
            tokenVariable:
              normalized.tokenVariable !== undefined
                ? interpolate(normalized.tokenVariable)
                : normalized.tokenVariable,
          }
          const tokenVar = normalizeOAuth2TokenVariable(oauth2.tokenVariable)
          return {
            ...input.auth,
            oauth2,
            token: variables[tokenVar] ?? '',
          }
        })()
      : {
          ...input.auth,
          token: interpolate(input.auth.token ?? ''),
          username: interpolate(input.auth.username ?? ''),
          password: interpolate(input.auth.password ?? ''),
        }
    headers = Object.fromEntries(
      applyAuth(
        auth,
        input.headers
          .filter(h => h.enabled !== false)
          .map(h => ({
            key: interpolate(h.key).toLowerCase(),
            value: interpolate(h.value),
          })),
      ).map(h => [h.key.toLowerCase(), h.value]),
    )
    if (input.auth.type === 'awssigv4') {
      const signed = signAwsSigV4({
        method: 'GET',
        url: url.toString().replace(/^ws(s?):/i, 'http$1:'),
        headers,
        config: awsSigV4Config,
        includeContentSha256: false,
      })
      headers = Object.fromEntries(
        Object.entries(signed).map(([key, value]) => [key.toLowerCase(), value]),
      )
    }
    // The transport owns handshake framing and subprotocol negotiation.
    for (const key of Object.keys(headers)) {
      if (
        [
          'host',
          'connection',
          'upgrade',
          'content-length',
          'transfer-encoding',
        ].includes(key)
        || key.startsWith('sec-websocket-')
      ) {
        throw new Error('invalid')
      }
    }
    if (/\{\{.*?\}\}/.test(decodeURI(url.toString())))
      throw new Error('invalid')
  }
  catch (cause) {
    if (
      cause instanceof Error
      && cause.message === 'HTTP_AWS_SIGV4_CONFIG_REQUIRED'
    ) {
      throw cause
    }
    throw new Error('WS_INVALID')
  }
  disposeWebSocket(owner)
  let socket: WebSocket
  try {
    socket = new WebSocket(url, {
      headers,
      handshakeTimeout: 15000,
      maxPayload: WS_MESSAGE_LIMIT,
      perMessageDeflate: false,
      followRedirects: false,
      rejectUnauthorized: !input.skipCertificateVerification,
    })
  }
  catch (cause) {
    if (
      cause instanceof Error
      && cause.message === 'HTTP_AWS_SIGV4_CONFIG_REQUIRED'
    ) {
      throw cause
    }
    throw new Error('WS_INVALID')
  }
  const connection: Connection = {
    socket,
    variables,
    maskedVariables,
    aiRedaction: {
      url: url.toString(),
      headers: Object.entries(headers).map(([key, value]) => ({ key, value })),
      secrets: aiSecrets,
    },
    view: {
      connectionId: input.connectionId,
      state: 'connecting',
      messages: [],
      lastId: 0,
      dropped: 0,
    },
    current: () => {
      try {
        return (
          getVaultPath() === vault
          && storage.environments.getActiveEnvironmentId()
          === input.environmentId
          && isHttpSessionCurrent(session.generation)
        )
      }
      catch {
        return false
      }
    },
  }
  connections.set(owner, connection)
  connection.timer = setInterval(() => checkContext(connection), 200)
  connection.timer.unref()
  socket.on('open', () => {
    if (checkContext(connection))
      connection.view.state = 'open'
  })
  socket.on('message', (data, binary) => {
    if (connection.view.state !== 'open' || !checkContext(connection))
      return
    const buffer = Array.isArray(data)
      ? Buffer.concat(data)
      : Buffer.from(data as Buffer)
    append(connection, 'incoming', buffer, binary)
  })
  socket.on('error', (error: NodeJS.ErrnoException) => {
    if (['closing', 'closed', 'error'].includes(connection.view.state))
      return
    connection.view.error
      = error.code === 'WS_ERR_UNSUPPORTED_MESSAGE_LENGTH'
        ? 'tooLarge'
        : 'network'
    connection.view.state = 'error'
    release(connection)
    socket.terminate()
  })
  socket.on('unexpected-response', (request, response) => {
    connection.view.error = 'handshake'
    connection.view.handshakeStatus = response.statusCode
    connection.view.state = 'error'
    release(connection)
    // Do not expose server bodies, headers or credentials in connection errors.
    response.destroy()
    request.destroy()
    socket.terminate()
  })
  socket.on('close', (code) => {
    if (connection.view.state !== 'error')
      connection.view.state = 'closed'
    connection.view.closeCode = code
    release(connection)
  })
  return structuredClone(connection.view)
}

export function readWebSocket(
  owner: number,
  id: string,
  after: number,
): WsView {
  const connection = owned(owner, id)
  if (['connecting', 'open'].includes(connection.view.state))
    checkContext(connection)
  return structuredClone({
    ...connection.view,
    messages: connection.view.messages.filter(m => m.id > after),
  })
}

// Provider projection only; the normal UI log remains unchanged.
export function readWebSocketForAi(
  owner: number,
  id: string,
  after: number,
): WsView {
  const view = readWebSocket(owner, id, after)
  const { url, headers, secrets } = owned(owner, id).aiRedaction
  // Mask each bounded message separately so a full session log cannot exceed
  // the history snapshot body limit and produce truncated JSON.
  function mask<T>(value: T): T {
    const snapshot = createHistorySnapshot(
      { method: 'GET', url, headers, body: '' },
      {
        status: null,
        statusText: '',
        headers: [],
        body: JSON.stringify(value),
        bodyKind: 'json',
        durationMs: 0,
        sizeBytes: 0,
        truncated: false,
      },
      secrets,
    )
    return JSON.parse(snapshot.response.body) as T
  }
  return {
    ...mask({ ...view, messages: [] }),
    messages: view.messages.map(message =>
      mask(
        message.kind === 'binary'
          ? { ...message, text: '[BINARY]', truncated: true }
          : message,
      ),
    ),
  }
}

export async function sendWebSocket(owner: number, id: string, text: string) {
  const connection = owned(owner, id)
  if (!checkContext(connection))
    throw new Error('WS_CONTEXT_CHANGED')
  if (connection.socket.readyState !== WebSocket.OPEN)
    throw new Error('WS_NOT_OPEN')
  const actual = interpolateHttpVariables(text, connection.variables)
  const data = Buffer.from(actual)
  if (data.length > WS_MESSAGE_LIMIT)
    throw new Error('WS_TOO_LARGE')
  if (connection.socket.bufferedAmount > WS_MESSAGE_LIMIT)
    throw new Error('WS_BUSY')
  const display = interpolateHttpVariables(text, connection.maskedVariables)
  await new Promise<void>((resolve, reject) =>
    connection.socket.send(data, { binary: false }, error =>
      error ? reject(new Error('WS_NETWORK')) : resolve()),
  )
  if (connection.view.state === 'open' && checkContext(connection))
    append(connection, 'outgoing', data, false, display)
}

export function disconnectWebSocket(owner: number, id: string) {
  const connection = owned(owner, id)
  if (!['open', 'connecting'].includes(connection.view.state))
    return
  connection.view.state = 'closing'
  release(connection)
  if (connection.socket.readyState === WebSocket.CONNECTING)
    connection.socket.terminate()
  else connection.socket.close(1000)
  connection.closeTimer = setTimeout(() => connection.socket.terminate(), 1000)
  connection.closeTimer.unref()
}

export function clearWebSocket(owner: number, id: string) {
  const connection = owned(owner, id)
  connection.view.messages = []
  connection.view.dropped = 0
  return connection.view.lastId
}

export function disposeWebSocket(owner: number, id?: string) {
  const connection = connections.get(owner)
  if (!connection || (id && connection.view.connectionId !== id))
    return
  connection.view.state = 'closed'
  release(connection)
  connection.view.messages = []
  connection.socket.terminate()
  connections.delete(owner)
}

/** Wait for the existing socket lifecycle; never start another connection. */
export function waitForWebSocket(
  owner: number,
  id: string,
  until: 'connected' | 'closed',
): Promise<void> {
  const connection = owned(owner, id)
  const ready = () =>
    until === 'connected'
      ? connection.view.state !== 'connecting'
      : ['closed', 'error'].includes(connection.view.state)
  if (ready())
    return Promise.resolve()
  return new Promise((resolve, reject) => {
    const socket = connection.socket
    const events = ['open', 'close', 'error', 'unexpected-response'] as const
    let timer: ReturnType<typeof setTimeout>
    function cleanup() {
      clearTimeout(timer)
      for (const event of events) socket.off(event, changed)
    }
    function changed() {
      if (!ready())
        return
      cleanup()
      resolve()
    }
    timer = setTimeout(
      () => {
        cleanup()
        reject(new Error('WS_TIMEOUT'))
      },
      until === 'connected' ? 20000 : 5000,
    )
    for (const event of events) socket.on(event, changed)
    changed()
  })
}
