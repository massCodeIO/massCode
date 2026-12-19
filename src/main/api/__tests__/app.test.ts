import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createApiApp } from '../app'

const context = vi.hoisted(() => ({
  getVaultPath: vi.fn(() => '/test-vault'),
  snippets: {
    createSnippet: vi.fn(),
    createSnippetContent: vi.fn(),
    deleteSnippet: vi.fn(),
    getSnippetById: vi.fn(() => null),
    getSnippets: vi.fn(() => []),
    getSnippetsCounts: vi.fn(() => ({ total: 0, trash: 0 })),
    updateSnippet: vi.fn(),
  },
  isIntegrationTokenAuthorized: vi.fn(
    (authorization?: string) => authorization === 'Bearer integration-token',
  ),
}))

vi.mock('../../storage/providers/markdown/runtime/paths', () => ({
  getVaultPath: context.getVaultPath,
}))

vi.mock('../../storage', () => ({
  useStorage: () => ({ snippets: context.snippets }),
}))

vi.mock('../../store', () => ({
  store: {
    preferences: {
      get: vi.fn(() => false),
      set: vi.fn(),
    },
  },
}))

vi.mock('../integrations/auth', () => ({
  isIntegrationTokenAuthorized: context.isIntegrationTokenAuthorized,
}))

const port = 4321
const sessionToken = 'mc_session_test-token'

function request(
  pathname: string,
  options: RequestInit = {},
  host = `localhost:${port}`,
): Request {
  const headers = new Headers(options.headers)
  headers.set('host', host)

  return new Request(`http://localhost:${port}${pathname}`, {
    ...options,
    headers,
  })
}

describe('local API security policy', () => {
  beforeEach(() => {
    context.getVaultPath.mockClear()
    context.isIntegrationTokenAuthorized.mockClear()
    Object.values(context.snippets).forEach(fn => fn.mockClear())
  })

  it.each([`localhost:${port}`, `127.0.0.1:${port}`, `LOCALHOST:${port}`])(
    'allows the expected Host %s',
    async (host) => {
      const app = createApiApp({ port, sessionToken, version: 'test' })
      const response = await app.handle(
        request(
          '/system/storage-vault-path',
          {
            headers: { authorization: `Bearer ${sessionToken}` },
          },
          host,
        ),
      )

      expect(response.status).toBe(200)
      expect(await response.json()).toEqual({ vaultPath: '/test-vault' })
    },
  )

  it.each(['evil.example:4321', 'localhost:9999', '127.0.0.1'])(
    'rejects unexpected Host %s',
    async (host) => {
      const app = createApiApp({ port, sessionToken, version: 'test' })
      const response = await app.handle(
        request(
          '/system/storage-vault-path',
          {
            headers: { authorization: `Bearer ${sessionToken}` },
          },
          host,
        ),
      )

      expect(response.status).toBe(403)
      expect(context.getVaultPath).not.toHaveBeenCalled()
    },
  )

  it('rejects a missing Host header', async () => {
    const app = createApiApp({ port, sessionToken, version: 'test' })
    const response = await app.handle(
      new Request(`http://localhost:${port}/system/storage-vault-path`, {
        headers: { authorization: `Bearer ${sessionToken}` },
      }),
    )

    expect(response.status).toBe(403)
    expect(context.getVaultPath).not.toHaveBeenCalled()
  })

  it.each([undefined, 'Bearer invalid'])(
    'rejects protected routes with authorization %s',
    async (authorization) => {
      const app = createApiApp({ port, sessionToken, version: 'test' })
      const response = await app.handle(
        request('/system/storage-vault-path', {
          headers: authorization ? { authorization } : undefined,
        }),
      )

      expect(response.status).toBe(401)
      expect(context.getVaultPath).not.toHaveBeenCalled()
    },
  )

  it('rejects an Integration API token on internal routes', async () => {
    const app = createApiApp({ port, sessionToken, version: 'test' })
    const response = await app.handle(
      request('/system/storage-vault-path', {
        headers: { authorization: 'Bearer integration-token' },
      }),
    )

    expect(response.status).toBe(401)
    expect(context.getVaultPath).not.toHaveBeenCalled()
  })

  it.each([
    ['GET', '/snippets', 200],
    ['GET', '/snippets/1', 404],
  ])(
    'accepts an Integration API token on %s %s for external extensions',
    async (method, pathname, status) => {
      const app = createApiApp({ port, sessionToken, version: 'test' })
      const response = await app.handle(
        request(pathname, {
          headers: { authorization: 'Bearer integration-token' },
          method,
        }),
      )

      expect(response.status).toBe(status)
    },
  )

  // Тело должно проходить валидацию DTO, иначе Elysia ответит 422 до guard.
  it.each([
    ['GET', '/snippets/abc', undefined],
    ['GET', '/snippets/counts', undefined],
    ['POST', '/snippets', { name: 'test' }],
    [
      'POST',
      '/snippets/1/contents',
      { label: 'a', language: 'plain_text', value: 'b' },
    ],
    ['PATCH', '/snippets/1', {}],
    ['DELETE', '/snippets/1', {}],
    ['DELETE', '/snippets/trash', {}],
  ])(
    'rejects an Integration API token on %s %s',
    async (method, pathname, body) => {
      const app = createApiApp({ port, sessionToken, version: 'test' })
      const response = await app.handle(
        request(pathname, {
          body: body ? JSON.stringify(body) : undefined,
          headers: {
            'authorization': 'Bearer integration-token',
            'content-type': 'application/json',
          },
          method,
        }),
      )

      expect(response.status).toBe(401)
      expect(context.snippets.getSnippetById).not.toHaveBeenCalled()
      expect(context.snippets.getSnippetsCounts).not.toHaveBeenCalled()
      expect(context.snippets.createSnippet).not.toHaveBeenCalled()
      expect(context.snippets.createSnippetContent).not.toHaveBeenCalled()
      expect(context.snippets.updateSnippet).not.toHaveBeenCalled()
      expect(context.snippets.deleteSnippet).not.toHaveBeenCalled()
    },
  )

  it('rejects snippet routes without a valid token', async () => {
    const app = createApiApp({ port, sessionToken, version: 'test' })
    const response = await app.handle(
      request('/snippets', {
        headers: { authorization: 'Bearer invalid' },
      }),
    )

    expect(response.status).toBe(401)
    expect(context.snippets.getSnippets).not.toHaveBeenCalled()
  })

  it('disables Swagger by default and allows GET/HEAD only when enableSwagger is true', async () => {
    const defaultApp = createApiApp({ port, sessionToken, version: 'test' })
    expect((await defaultApp.handle(request('/swagger/json'))).status).toBe(401)

    const app = createApiApp({
      enableSwagger: true,
      port,
      sessionToken,
      version: 'test',
    })

    const getResponse = await app.handle(request('/swagger/json'))
    const headResponse = await app.handle(
      request('/swagger/json', { method: 'HEAD' }),
    )
    const postResponse = await app.handle(
      request('/swagger/json', { method: 'POST' }),
    )

    expect(getResponse.status).toBe(200)
    expect(headResponse.status).toBe(200)
    expect(postResponse.status).toBe(401)
  })

  it.each(['/captures', '/captures/'])(
    'allows capture preflight only on the exact path %s',
    async (pathname) => {
      const app = createApiApp({ port, sessionToken, version: 'test' })
      const response = await app.handle(
        request(pathname, {
          headers: {
            'access-control-request-headers': 'authorization, content-type',
            'access-control-request-method': 'POST',
            'origin': 'chrome-extension://example',
          },
          method: 'OPTIONS',
        }),
      )

      expect(response.status).toBe(204)
      expect(response.headers.get('access-control-allow-origin')).toBe('*')
      expect(response.headers.get('access-control-allow-methods')).toBe(
        'POST, OPTIONS',
      )
    },
  )

  it('does not expose capture CORS or auth exemptions to other paths or methods', async () => {
    const app = createApiApp({ port, sessionToken, version: 'test' })
    const otherPath = await app.handle(
      request('/captures/extra', { method: 'OPTIONS' }),
    )
    const getCapture = await app.handle(
      request('/captures/', { method: 'GET' }),
    )

    expect(otherPath.status).toBe(401)
    expect(otherPath.headers.has('access-control-allow-origin')).toBe(false)
    expect(getCapture.status).toBe(401)
    expect(getCapture.headers.has('access-control-allow-origin')).toBe(false)
  })

  it('rejects invalid DTO body with 401 before body parsing or validation', async () => {
    const app = createApiApp({ port, sessionToken, version: 'test' })
    const response = await app.handle(
      request('/snippets', {
        body: JSON.stringify({ totallyInvalid: true }),
        headers: {
          'authorization': 'Bearer invalid',
          'content-type': 'application/json',
        },
        method: 'POST',
      }),
    )

    expect(response.status).toBe(401)
  })

  it('rejects oversized capture bodies with 413', async () => {
    const app = createApiApp({ port, sessionToken, version: 'test' })
    const oversized = JSON.stringify({
      target: 'code',
      title: 'x',
      content: 'a'.repeat(2 * 1024 * 1024 + 64),
    })
    const response = await app.handle(
      request('/captures', {
        body: oversized,
        headers: {
          'authorization': 'Bearer integration-token',
          'content-length': String(oversized.length),
          'content-type': 'application/json',
        },
        method: 'POST',
      }),
    )

    expect(response.status).toBe(413)
  })

  it('rate limits repeated unauthorized requests with 429', async () => {
    const app = createApiApp({
      port,
      rateLimit: true,
      sessionToken,
      version: 'test',
    })
    let lastStatus = 0
    for (let i = 0; i < 61; i++) {
      const response = await app.handle(
        request('/snippets', {
          headers: { authorization: 'Bearer wrong' },
        }),
      )
      lastStatus = response.status
    }

    expect(lastStatus).toBe(429)
  })

  it('keeps capture POST behind the integration token check', async () => {
    const app = createApiApp({ port, sessionToken, version: 'test' })
    const response = await app.handle(
      request('/captures/', {
        body: JSON.stringify({ target: 'notes', text: 'test' }),
        headers: { 'content-type': 'application/json' },
        method: 'POST',
      }),
    )

    expect(response.status).toBe(401)
    expect(response.headers.get('access-control-allow-origin')).toBe('*')
  })

  it('does not accept the internal session token for captures', async () => {
    const app = createApiApp({ port, sessionToken, version: 'test' })
    const response = await app.handle(
      request('/captures/', {
        body: JSON.stringify({ target: 'notes', text: 'test' }),
        headers: {
          'authorization': `Bearer ${sessionToken}`,
          'content-type': 'application/json',
        },
        method: 'POST',
      }),
    )

    expect(response.status).toBe(401)
    expect(context.isIntegrationTokenAuthorized).toHaveBeenCalledWith(
      `Bearer ${sessionToken}`,
    )
  })

  it('passes an authorized capture to capture validation', async () => {
    const app = createApiApp({ port, sessionToken, version: 'test' })
    const response = await app.handle(
      request('/captures/', {
        body: JSON.stringify({ target: 'code' }),
        headers: {
          'authorization': 'Bearer integration-token',
          'content-type': 'application/json',
        },
        method: 'POST',
      }),
    )

    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({
      message: 'Code capture requires selected text',
    })
    expect(response.headers.get('access-control-allow-origin')).toBe('*')
  })

  it('preserves capture CORS headers when mapStorageError returns 503', async () => {
    context.snippets.createSnippet.mockImplementationOnce(() => {
      throw Object.assign(
        new Error('EBUSY: resource busy, open /private/vault/a.md'),
        { code: 'EBUSY' },
      )
    })

    const app = createApiApp({ port, sessionToken, version: 'test' })
    const response = await app.handle(
      request('/captures/', {
        body: JSON.stringify({ target: 'code', text: 'console.log(1)' }),
        headers: {
          'authorization': 'Bearer integration-token',
          'content-type': 'application/json',
        },
        method: 'POST',
      }),
    )

    expect(response.status).toBe(503)
    expect(await response.json()).toEqual({
      message: 'Storage is temporarily busy',
    })
    expect(response.headers.get('access-control-allow-origin')).toBe('*')
  })
})
