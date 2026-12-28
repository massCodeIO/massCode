import type { HttpTransport } from '../../../shared/httpTransport'
import type {
  HttpOAuth2ClearResult,
  HttpOAuth2Config,
  HttpOAuth2TokenRequestPayload,
  HttpOAuth2TokenResult,
  HttpOAuth2TokenStatus,
} from '../../types/http'
import type { RuntimeHttpTransport } from './transportCore'
import { Buffer } from 'node:buffer'
import { createHash, randomBytes } from 'node:crypto'
import { createServer } from 'node:http'
import { shell } from 'electron'
import {
  DEFAULT_OAUTH2_HEADER_PREFIX,
  normalizeHttpOAuth2Config,
  normalizeOAuth2TokenVariable,
} from '../../../shared/httpAuth'
import { collectionVariables } from '../../../shared/httpCollection'
import { resolveHttpTransport } from '../../../shared/httpTransport'
import { interpolateHttpVariables } from '../../../shared/httpVariables'
import { useHttpStorage } from '../../storage'
import { getVaultPath } from '../../storage/providers/markdown/runtime/paths'
import { resolveHttpCollection } from '../collection'
import { maskSecretValues, resolveEnvironment } from './execute'
import {
  commitHttpSession,
  getHttpSession,
  isHttpSessionCurrent,
  readHttpSession,
} from './session'
import { getHttpDispatcher, requestWithRedirects } from './transport'
import { BLOCKED_METADATA_HOST_ERROR } from './transportCore'

const TOKEN_EXPIRY_BUFFER_MS = 30_000
const PKCE_CALLBACK_TIMEOUT_MS = 5 * 60_000
const TOKEN_REQUEST_TIMEOUT_MS = 30_000
const MAX_TOKEN_RESPONSE_BYTES = 1024 * 1024

interface OAuth2TokenRecord {
  generation: number
  tokenType?: string
  scope?: string
  expiresAt?: number
  fetchedAt: number
  refreshToken?: string
}

interface DeepLinkWaiter {
  state: string
  resolve: (result: { code: string }) => void
  reject: (error: Error) => void
  cleanup: () => void
}

const tokenMetadata = new Map<string, OAuth2TokenRecord>()
const deepLinkWaiters = new Map<string, DeepLinkWaiter>()

function metadataKey(
  vaultPath: string,
  environmentId: number | null,
  tokenVariable: string,
): string {
  return `${vaultPath}\0${environmentId ?? 'null'}\0${tokenVariable}`
}

function getValidRecord(
  vaultPath: string,
  environmentId: number | null,
  tokenVariable: string,
  generation: number,
): OAuth2TokenRecord | undefined {
  const key = metadataKey(vaultPath, environmentId, tokenVariable)
  const record = tokenMetadata.get(key)
  if (!record)
    return undefined
  if (record.generation !== generation) {
    tokenMetadata.delete(key)
    return undefined
  }
  return record
}

function isTokenExpired(expiresAt?: number): boolean {
  return expiresAt !== undefined && Date.now() >= expiresAt - TOKEN_EXPIRY_BUFFER_MS
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll('\'', '&#39;')
}

function renderCallbackPage(title: string, message: string, isError = false): string {
  const accent = isError ? '#dc2626' : '#16a34a'
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; margin: 0; min-height: 100vh; display: grid; place-items: center; background: #0f1115; color: #e5e7eb; }
    .card { max-width: 440px; padding: 28px 32px; border-radius: 12px; background: #181b20; border: 1px solid #2b303a; box-shadow: 0 12px 32px rgba(0,0,0,0.35); }
    h1 { margin: 0 0 8px; font-size: 18px; color: ${accent}; }
    p { margin: 0; font-size: 14px; line-height: 1.5; color: #b6bec9; }
  </style>
</head>
<body>
  <div class="card">
    <h1>${escapeHtml(title)}</h1>
    <p>${escapeHtml(message)}</p>
  </div>
</body>
</html>`
}

export function generatePkcePair(): { codeVerifier: string, codeChallenge: string } {
  const codeVerifier = randomBytes(32).toString('base64url')
  const codeChallenge = createHash('sha256')
    .update(codeVerifier)
    .digest('base64url')
  return { codeVerifier, codeChallenge }
}

export function generateOAuthState(): string {
  return randomBytes(24).toString('base64url')
}

function validateHttpUrl(rawUrl: string, errorCode: string): URL {
  const trimmed = rawUrl.trim()
  if (!trimmed)
    throw new Error(errorCode)
  let parsed: URL
  try {
    parsed = new URL(trimmed)
  }
  catch {
    throw new Error(errorCode)
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:')
    throw new Error(errorCode)
  return parsed
}

function encodeFormComponent(value: string): string {
  return encodeURIComponent(value).replaceAll('%20', '+')
}

export function collectOAuth2Secrets(oauth2?: HttpOAuth2Config): string[] {
  if (!oauth2?.clientSecret)
    return []
  const secrets = [oauth2.clientSecret]
  const clientId = oauth2.clientId?.trim() ?? ''
  if (clientId) {
    secrets.push(
      Buffer.from(`${clientId}:${oauth2.clientSecret}`).toString('base64'),
      Buffer.from(
        `${encodeFormComponent(clientId)}:${encodeFormComponent(oauth2.clientSecret)}`,
      ).toString('base64'),
    )
  }
  return secrets
}

function interpolateOAuth2Config(
  config: HttpOAuth2Config,
  variables: Record<string, string>,
): HttpOAuth2Config {
  const normalized = normalizeHttpOAuth2Config(config)
  const interpolateField = (value?: string) =>
    value !== undefined ? interpolateHttpVariables(value, variables) : value
  return {
    ...normalized,
    authUrl: interpolateField(normalized.authUrl),
    tokenUrl: interpolateField(normalized.tokenUrl) ?? '',
    clientId: interpolateField(normalized.clientId),
    clientSecret: interpolateField(normalized.clientSecret),
    scope: interpolateField(normalized.scope),
    audience: interpolateField(normalized.audience),
    redirectUri: interpolateField(normalized.redirectUri),
    headerPrefix: interpolateField(normalized.headerPrefix),
    tokenVariable: interpolateField(normalized.tokenVariable),
  }
}

export function handleOAuth2DeepLink(rawUrl: string): boolean {
  let parsed: URL
  try {
    parsed = new URL(rawUrl)
  }
  catch {
    return false
  }
  if (parsed.protocol !== 'masscode:' || parsed.hostname !== 'oauth')
    return false

  const state = parsed.searchParams.get('state') ?? ''
  const waiter = deepLinkWaiters.get(state)
  if (!waiter) {
    const hasOAuthParams
      = parsed.searchParams.has('state')
        || parsed.searchParams.has('code')
        || parsed.searchParams.has('error')
    if (hasOAuthParams && deepLinkWaiters.size === 1) {
      const activeWaiter = deepLinkWaiters.values().next().value
      activeWaiter?.reject(new Error('HTTP_OAUTH2_STATE_MISMATCH'))
    }
    return true
  }

  const error = parsed.searchParams.get('error')
  if (error) {
    const description = parsed.searchParams.get('error_description')
    waiter.reject(new Error(description ? `${error}: ${description}` : error))
    return true
  }

  const code = parsed.searchParams.get('code')
  if (!code) {
    waiter.reject(new Error('HTTP_OAUTH2_CODE_MISSING'))
    return true
  }

  waiter.resolve({ code })
  return true
}

function waitForDeepLinkCallback(
  state: string,
  signal: AbortSignal,
  timeoutMs = PKCE_CALLBACK_TIMEOUT_MS,
): Promise<{ code: string }> {
  return new Promise((resolve, reject) => {
    let settled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    function onAbort() {
      cleanup()
      reject(new Error('HTTP_OAUTH2_CANCELLED'))
    }
    function cleanup() {
      if (settled)
        return
      settled = true
      if (timer !== undefined)
        clearTimeout(timer)
      signal.removeEventListener('abort', onAbort)
      deepLinkWaiters.delete(state)
    }

    timer = setTimeout(() => {
      cleanup()
      reject(new Error('HTTP_OAUTH2_TIMEOUT'))
    }, timeoutMs)

    deepLinkWaiters.set(state, {
      state,
      resolve: (result) => {
        if (!settled) {
          cleanup()
          resolve(result)
        }
      },
      reject: (error) => {
        if (!settled) {
          cleanup()
          reject(error)
        }
      },
      cleanup,
    })

    if (signal.aborted) {
      onAbort()
      return
    }
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

async function startLoopbackCallbackServer(configuredRedirectUri?: string): Promise<{
  redirectUri: string
  waitForCallback: (
    expectedState: string,
    signal: AbortSignal,
    timeoutMs?: number,
  ) => Promise<{ code: string }>
  close: () => void
}> {
  let listenPort = 0
  let expectedPath = '/oauth/callback'
  let redirectHost = '127.0.0.1'
  let hasExplicitPort = false

  const trimmed = configuredRedirectUri?.trim()
  if (trimmed) {
    let parsed: URL
    try {
      parsed = new URL(trimmed)
    }
    catch {
      throw new Error('HTTP_OAUTH2_INVALID_REDIRECT_URI')
    }
    if (
      parsed.protocol !== 'http:'
      || (parsed.hostname !== '127.0.0.1' && parsed.hostname !== 'localhost')
      || parsed.search
      || parsed.hash
    ) {
      throw new Error('HTTP_OAUTH2_INVALID_REDIRECT_URI')
    }
    redirectHost = parsed.hostname
    expectedPath = parsed.pathname || '/'
    if (parsed.port) {
      listenPort = Number(parsed.port)
      if (!Number.isInteger(listenPort) || listenPort <= 0 || listenPort > 65535)
        throw new Error('HTTP_OAUTH2_INVALID_REDIRECT_URI')
      hasExplicitPort = true
    }
  }

  let settled = false
  let pendingExpectedState = ''
  let onCallbackResolve: ((res: { code: string }) => void) | null = null
  let onCallbackReject: ((err: Error) => void) | null = null

  const server = createServer((req, res) => {
    const requestUrl = new URL(req.url || '/', 'http://127.0.0.1')
    if (req.method !== 'GET' || requestUrl.pathname !== expectedPath) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
      res.end('Not Found')
      return
    }

    const hasOAuthParams
      = requestUrl.searchParams.has('state')
        || requestUrl.searchParams.has('code')
        || requestUrl.searchParams.has('error')
    const receivedState = requestUrl.searchParams.get('state') ?? ''
    if (!pendingExpectedState || receivedState !== pendingExpectedState) {
      res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' })
      res.end(
        renderCallbackPage(
          'Authorization Failed',
          'State verification failed. Return to massCode and try again.',
          true,
        ),
      )
      if (hasOAuthParams && !settled && onCallbackReject) {
        settled = true
        onCallbackReject(new Error('HTTP_OAUTH2_STATE_MISMATCH'))
      }
      return
    }

    const error = requestUrl.searchParams.get('error')
    if (error) {
      const description = requestUrl.searchParams.get('error_description')
      const message = description ? `${error}: ${description}` : error
      res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' })
      res.end(renderCallbackPage('Authorization Failed', message, true))
      if (!settled && onCallbackReject) {
        settled = true
        onCallbackReject(new Error(message))
      }
      return
    }

    const code = requestUrl.searchParams.get('code')
    if (!code) {
      res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' })
      res.end(
        renderCallbackPage(
          'Authorization Failed',
          'Authorization code is missing in callback parameters.',
          true,
        ),
      )
      if (!settled && onCallbackReject) {
        settled = true
        onCallbackReject(new Error('HTTP_OAUTH2_CODE_MISSING'))
      }
      return
    }

    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
    res.end(
      renderCallbackPage(
        'Authorization Complete',
        'You can close this browser tab and return to massCode.',
      ),
    )
    if (!settled && onCallbackResolve) {
      settled = true
      onCallbackResolve({ code })
    }
  })

  await new Promise<void>((resolve, reject) => {
    function onError(err: NodeJS.ErrnoException) {
      server.removeListener('listening', onListening)
      if (err.code === 'EADDRINUSE') {
        reject(new Error('HTTP_OAUTH2_REDIRECT_PORT_IN_USE'))
        return
      }
      reject(err)
    }
    function onListening() {
      server.removeListener('error', onError)
      resolve()
    }
    server.once('error', onError)
    server.once('listening', onListening)
    server.listen(listenPort, '127.0.0.1')
  })

  const address = server.address()
  const actualPort
    = address && typeof address === 'object' ? address.port : listenPort
  const redirectUri = hasExplicitPort
    ? `http://${redirectHost}:${listenPort}${expectedPath}`
    : `http://${redirectHost}:${actualPort}${expectedPath}`

  const close = () => {
    try {
      server.close()
      server.closeAllConnections?.()
    }
    catch {}
  }

  const waitForCallback = (
    expectedState: string,
    signal: AbortSignal,
    timeoutMs = PKCE_CALLBACK_TIMEOUT_MS,
  ) => {
    pendingExpectedState = expectedState
    return new Promise<{ code: string }>((resolve, reject) => {
      let timer: ReturnType<typeof setTimeout> | undefined
      function cleanup() {
        if (timer !== undefined)
          clearTimeout(timer)
        signal.removeEventListener('abort', onAbort)
      }
      function onAbort() {
        if (settled)
          return
        settled = true
        cleanup()
        reject(new Error('HTTP_OAUTH2_CANCELLED'))
      }
      onCallbackResolve = (value) => {
        cleanup()
        resolve(value)
      }
      onCallbackReject = (error) => {
        cleanup()
        reject(error)
      }
      timer = setTimeout(() => {
        if (settled)
          return
        settled = true
        cleanup()
        reject(new Error('HTTP_OAUTH2_TIMEOUT'))
      }, timeoutMs)

      if (signal.aborted) {
        onAbort()
        return
      }
      signal.addEventListener('abort', onAbort, { once: true })
    })
  }

  return { redirectUri, waitForCallback, close }
}

interface TokenResponseData {
  accessToken: string
  tokenType?: string
  expiresIn?: number
  refreshToken?: string
  scope?: string
}

async function readTokenBody(body: NodeJS.ReadableStream): Promise<string> {
  const chunks: Buffer[] = []
  let received = 0
  for await (const chunk of body as AsyncIterable<Buffer>) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    if (received + buf.length > MAX_TOKEN_RESPONSE_BYTES) {
      throw new Error('HTTP_OAUTH2_RESPONSE_TOO_LARGE')
    }
    chunks.push(buf)
    received += buf.length
  }
  return Buffer.concat(chunks).toString('utf-8')
}

async function postTokenEndpoint(options: {
  config: HttpOAuth2Config
  params: URLSearchParams
  transport: RuntimeHttpTransport
  signal: AbortSignal
  secretsToMask: string[]
}): Promise<TokenResponseData> {
  const tokenUrl = validateHttpUrl(
    options.config.tokenUrl,
    'HTTP_OAUTH2_INVALID_TOKEN_URL',
  ).toString()

  const params = new URLSearchParams(options.params)
  const headers: Record<string, string> = {
    'Accept': 'application/json',
    'Content-Type': 'application/x-www-form-urlencoded',
  }

  const clientId = options.config.clientId?.trim() ?? ''
  const clientSecret = options.config.clientSecret ?? ''
  const clientAuth = options.config.clientAuth ?? 'body'
  const secretsToMask = [...options.secretsToMask, ...collectOAuth2Secrets(options.config)]

  if (
    clientAuth === 'header'
    && (clientSecret || options.config.grantType !== 'authorization_code_pkce')
  ) {
    if (!clientId)
      throw new Error('HTTP_OAUTH2_CLIENT_ID_REQUIRED')
    const encoded = Buffer.from(
      `${encodeFormComponent(clientId)}:${encodeFormComponent(clientSecret)}`,
    ).toString('base64')
    headers.Authorization = `Basic ${encoded}`
    secretsToMask.push(encoded)
  }
  else {
    if (clientId && !params.has('client_id'))
      params.set('client_id', clientId)
    if (clientSecret && !params.has('client_secret'))
      params.set('client_secret', clientSecret)
  }

  const tokenTransport: RuntimeHttpTransport = {
    ...options.transport,
    followRedirects: false,
    maxRedirects: 0,
    followAuthorizationHeader: false,
  }
  const timeoutMs = tokenTransport.timeoutMs || TOKEN_REQUEST_TIMEOUT_MS
  try {
    const response = await requestWithRedirects(
      tokenUrl,
      {
        method: 'POST',
        headers,
        body: params.toString(),
        signal: options.signal,
        headersTimeout: timeoutMs,
        bodyTimeout: timeoutMs,
        maxRedirections: 0,
        dispatcher: getHttpDispatcher(tokenTransport),
      },
      tokenTransport,
    )

    const rawBody = await readTokenBody(
      response.body as unknown as NodeJS.ReadableStream,
    )

    let parsed: Record<string, unknown> | null = null
    try {
      parsed = JSON.parse(rawBody) as Record<string, unknown>
    }
    catch {
      const formParsed = new URLSearchParams(rawBody)
      if (formParsed.has('access_token') || formParsed.has('error')) {
        parsed = Object.fromEntries(formParsed.entries())
      }
    }

    if (response.statusCode < 200 || response.statusCode >= 300) {
      const oauthError
        = typeof parsed?.error === 'string' ? parsed.error : undefined
      const oauthDescription
        = typeof parsed?.error_description === 'string'
          ? parsed.error_description
          : undefined
      const detail = oauthError
        ? oauthDescription
          ? `${oauthError}: ${oauthDescription}`
          : oauthError
        : `HTTP ${response.statusCode}`
      throw new Error(maskSecretValues(detail, secretsToMask))
    }

    const accessToken
      = typeof parsed?.access_token === 'string' ? parsed.access_token : ''
    if (!accessToken) {
      const oauthError
        = typeof parsed?.error === 'string' ? parsed.error : undefined
      const oauthDescription
        = typeof parsed?.error_description === 'string'
          ? parsed.error_description
          : undefined
      if (oauthError) {
        throw new Error(
          maskSecretValues(
            oauthDescription ? `${oauthError}: ${oauthDescription}` : oauthError,
            secretsToMask,
          ),
        )
      }
      throw new Error('HTTP_OAUTH2_ACCESS_TOKEN_MISSING')
    }

    const expiresInRaw = parsed?.expires_in
    const expiresIn
      = typeof expiresInRaw === 'number' && Number.isFinite(expiresInRaw)
        ? expiresInRaw
        : typeof expiresInRaw === 'string' && /^\d+(?:\.\d+)?$/.test(expiresInRaw)
          ? Number(expiresInRaw)
          : undefined

    return {
      accessToken,
      tokenType:
        typeof parsed?.token_type === 'string' ? parsed.token_type : undefined,
      expiresIn,
      refreshToken:
        typeof parsed?.refresh_token === 'string'
          ? parsed.refresh_token
          : undefined,
      scope: typeof parsed?.scope === 'string' ? parsed.scope : undefined,
    }
  }
  catch (error) {
    if (error instanceof Error) {
      if (error.message === BLOCKED_METADATA_HOST_ERROR) {
        throw error
      }
      if (error.name === 'AbortError' && error.message !== 'HTTP_OAUTH2_CANCELLED') {
        throw new Error('HTTP_OAUTH2_TIMEOUT')
      }
      throw new Error(maskSecretValues(error.message, secretsToMask))
    }
    throw new Error(maskSecretValues(String(error), secretsToMask))
  }
}

function buildStatus(
  vaultPath: string,
  environmentId: number | null,
  tokenVariable?: string,
  sessionVariables?: Record<string, string>,
  generation?: number,
): HttpOAuth2TokenStatus {
  const tokenVar = normalizeOAuth2TokenVariable(tokenVariable)
  const snapshot
    = sessionVariables !== undefined && generation !== undefined
      ? { generation, variables: sessionVariables }
      : readHttpSession(vaultPath, environmentId)

  const token = snapshot.variables[tokenVar]
  const hasToken = Boolean(token)
  const record = getValidRecord(
    vaultPath,
    environmentId,
    tokenVar,
    snapshot.generation,
  )

  return {
    hasToken,
    hasRefreshToken: Boolean(record?.refreshToken),
    tokenVariable: tokenVar,
    tokenType: hasToken ? record?.tokenType : undefined,
    scope: hasToken ? record?.scope : undefined,
    expiresAt: hasToken ? record?.expiresAt : undefined,
    fetchedAt: hasToken ? record?.fetchedAt : undefined,
    expired: hasToken ? isTokenExpired(record?.expiresAt) : false,
  }
}

function storeOAuth2TokenInSession(options: {
  vaultPath: string
  environmentId: number | null
  generation: number
  tokenVariable: string
  token: TokenResponseData
  fallbackRefreshToken?: string
}): HttpOAuth2TokenStatus {
  const now = Date.now()
  const expiresAt
    = options.token.expiresIn !== undefined && options.token.expiresIn >= 0
      ? now + options.token.expiresIn * 1000
      : undefined
  const refreshToken
    = options.token.refreshToken ?? options.fallbackRefreshToken

  const limit = commitHttpSession(
    options.generation,
    new Map([[options.tokenVariable, options.token.accessToken]]),
  )
  if (limit)
    throw new Error('HTTP_OAUTH2_SESSION_LIMIT')

  tokenMetadata.set(
    metadataKey(options.vaultPath, options.environmentId, options.tokenVariable),
    {
      generation: options.generation,
      tokenType: options.token.tokenType ?? DEFAULT_OAUTH2_HEADER_PREFIX,
      scope: options.token.scope,
      expiresAt,
      fetchedAt: now,
      refreshToken,
    },
  )

  const session = readHttpSession(options.vaultPath, options.environmentId)
  return buildStatus(
    options.vaultPath,
    options.environmentId,
    options.tokenVariable,
    session.variables,
    session.generation,
  )
}

export function resolveOAuth2TokenVariable(
  vaultPath: string,
  environmentId: number | null,
  tokenVariable?: string,
  scope?: { requestId?: number | null, folderId?: number | null },
): string {
  if (!tokenVariable || !tokenVariable.includes('{{'))
    return normalizeOAuth2TokenVariable(tokenVariable)
  const storage = useHttpStorage()
  const folderId
    = scope?.folderId !== undefined
      ? scope.folderId
      : scope?.requestId != null
        ? storage.requests.getRequestById(scope.requestId)?.folderId
        : undefined
  const collection = resolveHttpCollection(folderId)
  const session = readHttpSession(vaultPath, environmentId)
  const environment = resolveEnvironment(environmentId)
  const variables = {
    ...collectionVariables(collection?.config),
    ...environment.variables,
    ...session.variables,
  }
  return normalizeOAuth2TokenVariable(
    interpolateHttpVariables(tokenVariable, variables),
  )
}

export function getOAuth2TokenStatus(
  vaultPath: string,
  environmentId: number | null,
  tokenVariable?: string,
  scope?: { requestId?: number | null, folderId?: number | null },
): HttpOAuth2TokenStatus {
  const resolved = resolveOAuth2TokenVariable(
    vaultPath,
    environmentId,
    tokenVariable,
    scope,
  )
  return buildStatus(vaultPath, environmentId, resolved)
}

export function clearOAuth2Token(
  vaultPath: string,
  environmentId: number | null,
  tokenVariable?: string,
  scope?: { requestId?: number | null, folderId?: number | null },
): HttpOAuth2ClearResult {
  const tokenVar = resolveOAuth2TokenVariable(
    vaultPath,
    environmentId,
    tokenVariable,
    scope,
  )
  const session = getHttpSession(vaultPath, environmentId)
  tokenMetadata.delete(metadataKey(vaultPath, environmentId, tokenVar))
  commitHttpSession(session.generation, new Map([[tokenVar, null]]))
  return {
    ok: true,
    status: buildStatus(vaultPath, environmentId, tokenVar),
  }
}

async function fetchClientCredentials(options: {
  config: HttpOAuth2Config
  transport: RuntimeHttpTransport
  signal: AbortSignal
  secretsToMask: string[]
}): Promise<TokenResponseData> {
  const params = new URLSearchParams({ grant_type: 'client_credentials' })
  if (options.config.scope?.trim())
    params.set('scope', options.config.scope.trim())
  if (options.config.audience?.trim())
    params.set('audience', options.config.audience.trim())
  return postTokenEndpoint({
    config: options.config,
    params,
    transport: options.transport,
    signal: options.signal,
    secretsToMask: options.secretsToMask,
  })
}

async function refreshWithToken(options: {
  config: HttpOAuth2Config
  refreshToken: string
  transport: RuntimeHttpTransport
  signal: AbortSignal
  secretsToMask: string[]
}): Promise<TokenResponseData> {
  const params = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: options.refreshToken,
  })
  if (options.config.scope?.trim())
    params.set('scope', options.config.scope.trim())
  return postTokenEndpoint({
    config: options.config,
    params,
    transport: options.transport,
    signal: options.signal,
    secretsToMask: [...options.secretsToMask, options.refreshToken],
  })
}

async function fetchAuthorizationCodePkce(options: {
  config: HttpOAuth2Config
  transport: HttpTransport
  signal: AbortSignal
  secretsToMask: string[]
  openExternal: (url: string) => Promise<void>
}): Promise<TokenResponseData> {
  const authUrl = validateHttpUrl(
    options.config.authUrl ?? '',
    'HTTP_OAUTH2_INVALID_AUTH_URL',
  )
  validateHttpUrl(options.config.tokenUrl, 'HTTP_OAUTH2_INVALID_TOKEN_URL')

  const clientId = options.config.clientId?.trim()
  if (!clientId)
    throw new Error('HTTP_OAUTH2_CLIENT_ID_REQUIRED')

  const { codeVerifier, codeChallenge } = generatePkcePair()
  const state = generateOAuthState()
  const secretsToMask = [...options.secretsToMask, codeVerifier]

  const configuredRedirect = options.config.redirectUri?.trim() ?? ''
  const useDeepLink = configuredRedirect.startsWith('masscode://')

  let redirectUri = configuredRedirect
  let closeLoopback: (() => void) | undefined
  let callbackPromise: Promise<{ code: string }>

  if (useDeepLink) {
    let parsedRedirect: URL
    try {
      parsedRedirect = new URL(configuredRedirect)
    }
    catch {
      throw new Error('HTTP_OAUTH2_INVALID_REDIRECT_URI')
    }
    if (
      parsedRedirect.protocol !== 'masscode:'
      || parsedRedirect.hostname !== 'oauth'
      || parsedRedirect.search
      || parsedRedirect.hash
    ) {
      throw new Error('HTTP_OAUTH2_INVALID_REDIRECT_URI')
    }
    callbackPromise = waitForDeepLinkCallback(state, options.signal)
  }
  else {
    const loopback = await startLoopbackCallbackServer(configuredRedirect)
    redirectUri = loopback.redirectUri
    closeLoopback = loopback.close
    callbackPromise = loopback.waitForCallback(state, options.signal)
  }

  // Attach a no-op rejection handler before awaiting openExternal so that
  // synchronous or early callback failures never surface as unhandled rejections.
  callbackPromise.catch(() => {})

  try {
    authUrl.searchParams.set('response_type', 'code')
    authUrl.searchParams.set('client_id', clientId)
    authUrl.searchParams.set('redirect_uri', redirectUri)
    authUrl.searchParams.set('state', state)
    authUrl.searchParams.set('code_challenge', codeChallenge)
    authUrl.searchParams.set('code_challenge_method', 'S256')
    if (options.config.scope?.trim())
      authUrl.searchParams.set('scope', options.config.scope.trim())
    if (options.config.audience?.trim())
      authUrl.searchParams.set('audience', options.config.audience.trim())

    await options.openExternal(authUrl.toString())
    const { code } = await callbackPromise

    const tokenParams = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
      code_verifier: codeVerifier,
    })
    if (options.config.audience?.trim())
      tokenParams.set('audience', options.config.audience.trim())

    return await postTokenEndpoint({
      config: options.config,
      params: tokenParams,
      transport: options.transport,
      signal: options.signal,
      secretsToMask,
    })
  }
  finally {
    closeLoopback?.()
  }
}

export async function requestOAuth2Token(
  payload: HttpOAuth2TokenRequestPayload,
  signal?: AbortSignal,
  options?: { openExternal?: (url: string) => Promise<void> },
): Promise<HttpOAuth2TokenResult> {
  const storage = useHttpStorage()
  const vaultPath = getVaultPath()

  if (storage.environments.getActiveEnvironmentId() !== payload.environmentId)
    return { ok: false, error: 'HTTP_OAUTH2_CONTEXT_CHANGED' }

  const folderId
    = payload.folderId !== undefined
      ? payload.folderId
      : payload.requestId != null
        ? storage.requests.getRequestById(payload.requestId)?.folderId
        : undefined
  const collection = resolveHttpCollection(folderId)
  const config = collection?.config
  const session = getHttpSession(vaultPath, payload.environmentId)
  const environment = resolveEnvironment(payload.environmentId)
  const variables = {
    ...collectionVariables(config),
    ...environment.variables,
    ...session.variables,
  }

  const interpolated = interpolateOAuth2Config(payload.oauth2, variables)
  const tokenVariable = normalizeOAuth2TokenVariable(interpolated.tokenVariable)
  const secretsToMask = [
    ...environment.secretValues,
    ...Object.values(session.variables),
    interpolated.clientSecret ?? '',
  ].filter(Boolean)

  const transport = resolveHttpTransport(
    {
      timeoutMs: payload.timeoutMs ?? TOKEN_REQUEST_TIMEOUT_MS,
      skipCertificateVerification: payload.skipCertificateVerification,
    },
    collection?.config?.runtime.transport,
    true,
  )

  const controller = new AbortController()
  const onAbort = () => controller.abort()
  signal?.addEventListener('abort', onAbort, { once: true })
  if (signal?.aborted)
    onAbort()

  let contextChanged = false
  const contextTimer = setInterval(() => {
    if (
      getVaultPath() !== vaultPath
      || storage.environments.getActiveEnvironmentId() !== payload.environmentId
      || !isHttpSessionCurrent(session.generation)
    ) {
      contextChanged = true
      controller.abort()
    }
  }, 100)

  try {
    const existingRecord = getValidRecord(
      vaultPath,
      payload.environmentId,
      tokenVariable,
      session.generation,
    )

    let tokenData: TokenResponseData
    if (payload.refresh) {
      if (!existingRecord?.refreshToken)
        return { ok: false, error: 'HTTP_OAUTH2_REFRESH_TOKEN_MISSING' }
      tokenData = await refreshWithToken({
        config: interpolated,
        refreshToken: existingRecord.refreshToken,
        transport,
        signal: controller.signal,
        secretsToMask,
      })
    }
    else if (interpolated.grantType === 'authorization_code_pkce') {
      tokenData = await fetchAuthorizationCodePkce({
        config: interpolated,
        transport,
        signal: controller.signal,
        secretsToMask,
        openExternal:
          options?.openExternal
          ?? (url => shell.openExternal(url)),
      })
    }
    else {
      tokenData = await fetchClientCredentials({
        config: interpolated,
        transport,
        signal: controller.signal,
        secretsToMask,
      })
    }

    if (
      contextChanged
      || getVaultPath() !== vaultPath
      || storage.environments.getActiveEnvironmentId() !== payload.environmentId
      || !isHttpSessionCurrent(session.generation)
    ) {
      return { ok: false, error: 'HTTP_OAUTH2_CONTEXT_CHANGED' }
    }

    const status = storeOAuth2TokenInSession({
      vaultPath,
      environmentId: payload.environmentId,
      generation: session.generation,
      tokenVariable,
      token: tokenData,
      fallbackRefreshToken: payload.refresh
        ? existingRecord?.refreshToken
        : undefined,
    })

    return { ok: true, status }
  }
  catch (error) {
    if (contextChanged)
      return { ok: false, error: 'HTTP_OAUTH2_CONTEXT_CHANGED' }
    if (signal?.aborted)
      return { ok: false, error: 'HTTP_OAUTH2_CANCELLED' }
    const message
      = error instanceof Error ? error.message : String(error)
    return {
      ok: false,
      error: maskSecretValues(message, secretsToMask),
    }
  }
  finally {
    clearInterval(contextTimer)
    signal?.removeEventListener('abort', onAbort)
  }
}

export async function resolveOAuth2TokenForExecution(options: {
  oauth2?: HttpOAuth2Config
  vaultPath: string
  environmentId: number | null
  sessionGeneration: number
  isRun: boolean
  variables: Record<string, string>
  transport: RuntimeHttpTransport
  signal: AbortSignal
  secretsToMask: string[]
  onToken?: (tokenVariable: string, token: string) => void
}): Promise<string> {
  const config = normalizeHttpOAuth2Config(options.oauth2)
  const tokenVariable = normalizeOAuth2TokenVariable(config.tokenVariable)
  const existingToken = options.variables[tokenVariable]
  const record = !options.isRun
    ? getValidRecord(
        options.vaultPath,
        options.environmentId,
        tokenVariable,
        options.sessionGeneration,
      )
    : undefined

  if (existingToken && !isTokenExpired(record?.expiresAt)) {
    return existingToken
  }

  let tokenData: TokenResponseData | undefined

  if (record?.refreshToken) {
    try {
      tokenData = await refreshWithToken({
        config,
        refreshToken: record.refreshToken,
        transport: options.transport,
        signal: options.signal,
        secretsToMask: options.secretsToMask,
      })
    }
    catch (error) {
      if (config.grantType !== 'client_credentials')
        throw error
    }
  }

  if (!tokenData) {
    if (config.grantType === 'client_credentials') {
      tokenData = await fetchClientCredentials({
        config,
        transport: options.transport,
        signal: options.signal,
        secretsToMask: options.secretsToMask,
      })
    }
    else {
      throw new Error('HTTP_OAUTH2_TOKEN_REQUIRED')
    }
  }

  if (!options.isRun) {
    storeOAuth2TokenInSession({
      vaultPath: options.vaultPath,
      environmentId: options.environmentId,
      generation: options.sessionGeneration,
      tokenVariable,
      token: tokenData,
      fallbackRefreshToken: record?.refreshToken,
    })
  }
  options.onToken?.(tokenVariable, tokenData.accessToken)
  return tokenData.accessToken
}
