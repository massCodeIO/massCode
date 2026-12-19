import { swagger } from '@elysiajs/swagger'
import { Elysia } from 'elysia'
import { isIntegrationTokenAuthorized } from './integrations/auth'
import { createMcpRoute } from './mcp/route'
import captures from './routes/captures'
import folders from './routes/folders'
import httpEnvironments from './routes/http-environments'
import httpFolders from './routes/http-folders'
import httpHistory from './routes/http-history'
import httpImport from './routes/http-import'
import httpRequests from './routes/http-requests'
import imports from './routes/imports'
import internalLinks from './routes/internal-links'
import noteFolders from './routes/note-folders'
import noteTags from './routes/note-tags'
import notes from './routes/notes'
import notesDashboard from './routes/notes-dashboard'
import notesGraph from './routes/notes-graph'
import snippets from './routes/snippets'
import system from './routes/system'
import tags from './routes/tags'
import { isSessionTokenAuthorized } from './sessionAuth'

const CAPTURE_PATHS = new Set(['/captures', '/captures/'])
const MAX_CAPTURE_BODY_BYTES = 2 * 1024 * 1024
const AUTH_FAILURE_WINDOW_MS = 60_000
const AUTH_FAILURE_LIMIT = 60
const SNIPPETS_PATH_RE = /^\/snippets\/?$/
const SNIPPET_PATH_RE = /^\/snippets\/\d+\/?$/
const CAPTURE_CORS_HEADERS = {
  'access-control-allow-headers': 'Authorization, Content-Type',
  'access-control-allow-methods': 'POST, OPTIONS',
  'access-control-allow-origin': '*',
}

interface CreateApiAppOptions {
  enableSwagger?: boolean
  port: number
  rateLimit?: boolean
  sessionToken: string
  version: string
}

function isAllowedHost(host: string | null, port: number): boolean {
  if (!host) {
    return false
  }

  const normalizedHost = host.toLowerCase()
  return (
    normalizedHost === `localhost:${port}`
    || normalizedHost === `127.0.0.1:${port}`
  )
}

function isSwaggerRequest(method: string, pathname: string): boolean {
  return (
    (method === 'GET' || method === 'HEAD')
    && (pathname === '/swagger' || pathname.startsWith('/swagger/'))
  )
}

function isCaptureRequest(method: string, pathname: string): boolean {
  return (
    (method === 'POST' || method === 'OPTIONS') && CAPTURE_PATHS.has(pathname)
  )
}

// Внешние расширения (Raycast, VS Code) не знают session token, поэтому
// чтение сниппетов доступно и по Integration API token. Создание сниппетов
// расширения выполняют через /captures.
function isIntegrationSnippetsRequest(
  method: string,
  pathname: string,
): boolean {
  return (
    method === 'GET'
    && (SNIPPETS_PATH_RE.test(pathname) || SNIPPET_PATH_RE.test(pathname))
  )
}

export function createApiApp(
  {
    enableSwagger = false,
    port,
    rateLimit = true,
    sessionToken,
    version,
  }: CreateApiAppOptions,
  app = new Elysia(),
) {
  let authFailures: number[] = []

  function recordAuthFailure(): boolean {
    if (!rateLimit) {
      return false
    }
    const now = Date.now()
    authFailures = authFailures.filter(
      timestamp => now - timestamp < AUTH_FAILURE_WINDOW_MS,
    )
    authFailures.push(now)
    return authFailures.length > AUTH_FAILURE_LIMIT
  }

  function isRateLimited(): boolean {
    if (!rateLimit) {
      return false
    }
    const now = Date.now()
    authFailures = authFailures.filter(
      timestamp => now - timestamp < AUTH_FAILURE_WINDOW_MS,
    )
    return authFailures.length > AUTH_FAILURE_LIMIT
  }

  let instance = app.onRequest(({ request, set }) => {
    const url = new URL(request.url)

    if (!isAllowedHost(request.headers.get('host'), port)) {
      return Response.json(
        { message: 'Forbidden request host' },
        { status: 403 },
      )
    }

    if (url.pathname === '/mcp' || url.pathname === '/mcp/') {
      return
    }

    if (isCaptureRequest(request.method, url.pathname)) {
      if (request.method === 'OPTIONS') {
        return new Response(null, {
          headers: CAPTURE_CORS_HEADERS,
          status: 204,
        })
      }

      Object.assign(set.headers, CAPTURE_CORS_HEADERS)
      const contentLength = Number(request.headers.get('content-length') ?? 0)
      if (
        Number.isFinite(contentLength)
        && contentLength > MAX_CAPTURE_BODY_BYTES
      ) {
        return Response.json(
          { message: 'Capture payload exceeds the 2 MiB limit' },
          { headers: CAPTURE_CORS_HEADERS, status: 413 },
        )
      }
      return
    }

    if (enableSwagger && isSwaggerRequest(request.method, url.pathname)) {
      return
    }

    if (isRateLimited()) {
      return Response.json(
        { message: 'Too many unauthorized requests' },
        { status: 429 },
      )
    }

    const authorization = request.headers.get('authorization') ?? undefined

    if (isSessionTokenAuthorized(authorization, sessionToken)) {
      return
    }

    if (
      isIntegrationSnippetsRequest(request.method, url.pathname)
      && isIntegrationTokenAuthorized(authorization)
    ) {
      return
    }

    if (recordAuthFailure()) {
      return Response.json(
        { message: 'Too many unauthorized requests' },
        { status: 429 },
      )
    }

    return Response.json(
      { message: 'Unauthorized request' },
      { status: 401 },
    )
  })

  if (enableSwagger) {
    instance = instance.use(
      swagger({
        documentation: {
          info: {
            title: 'massCode API',
            version,
          },
        },
      }),
    )
  }

  return instance
    .use(createMcpRoute(port, version))
    .use(captures)
    .options('/captures', () => '', { detail: { hide: true } })
    .options('/captures/', () => '', { detail: { hide: true } })
    .use(snippets)
    .use(folders)
    .use(system)
    .use(tags)
    .use(notesDashboard)
    .use(notesGraph)
    .use(notes)
    .use(noteFolders)
    .use(noteTags)
    .use(internalLinks)
    .use(httpFolders)
    .use(httpRequests)
    .use(httpEnvironments)
    .use(httpHistory)
    .use(httpImport)
    .use(imports)
}
