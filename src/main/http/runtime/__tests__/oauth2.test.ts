import type { RequestListener } from 'node:http'
import { Buffer } from 'node:buffer'
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HttpCookieJar } from '../../cookies/jar'
import { executeHttpRequest } from '../execute'
import {
  clearOAuth2Token,
  getOAuth2TokenStatus,
  handleOAuth2DeepLink,
  requestOAuth2Token,
} from '../oauth2'
import { getHttpSession, resetHttpSession } from '../session'

const state = vi.hoisted(() => ({
  jar: null as unknown as HttpCookieJar,
  historyAppend: vi.fn((entry: Record<string, unknown>) => ({
    id: 1,
    ...entry,
  })),
  activeEnvironmentId: 1 as number | null,
  environments: [
    {
      id: 1,
      name: 'Dev',
      variables: {
        clientId: 'env-client',
      },
      secretKeys: ['clientSecret'],
    },
  ],
  secrets: {
    1: { clientSecret: 'top-secret-client-secret' },
  } as Record<string, Record<string, string>>,
}))

vi.mock('electron', () => ({
  shell: {
    openExternal: vi.fn(async () => {}),
  },
}))
vi.mock('../../scripts/trust', () => ({
  scriptsTrusted: () => true,
}))
vi.mock('../../scripts/execute', () => ({
  executeScript: async () => ({
    output: { variables: {}, tests: [] },
  }),
}))
vi.mock('../../cookies/store', () => ({ getHttpCookieJar: () => state.jar }))
vi.mock('../../secrets', () => ({
  getEnvironmentSecrets: (id: string) => state.secrets[id] ?? {},
}))
vi.mock('../../../storage/providers/markdown/runtime/paths', () => ({
  getVaultPath: () => '/oauth2-runtime-test',
}))
vi.mock('../../../storage', () => ({
  useHttpStorage: () => ({
    environments: {
      getActiveEnvironmentId: () => state.activeEnvironmentId,
      getEnvironments: () => state.environments,
    },
    requests: {
      getRequestById: () => null,
    },
    folders: {
      getFolders: () => [],
    },
    history: {
      appendEntry: state.historyAppend,
    },
  }),
}))

const servers: ReturnType<typeof createServer>[] = []

async function startServer(handler: RequestListener) {
  const instance = createServer(handler)
  servers.push(instance)
  await new Promise<void>((resolve, reject) => {
    instance.once('error', reject)
    instance.listen(0, '127.0.0.1', resolve)
  })
  return (instance.address() as { port: number }).port
}

async function readBody(req: Parameters<RequestListener>[0]): Promise<string> {
  const chunks: Buffer[] = []
  for await (const chunk of req)
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
  return Buffer.concat(chunks).toString('utf-8')
}

beforeEach(() => {
  state.jar = new HttpCookieJar()
  state.historyAppend.mockClear()
  state.activeEnvironmentId = 1
  resetHttpSession()
})

afterEach(async () => {
  while (servers.length) {
    const instance = servers.pop()
    if (instance) {
      instance.closeAllConnections?.()
      await new Promise<void>(resolve => instance.close(() => resolve()))
    }
  }
})

describe('oAuth 2.0 runtime', () => {
  it('fetches client_credentials token (body + header), stores it in session, and refreshes/clears it', async () => {
    let callCount = 0
    const port = await startServer(async (req, res) => {
      const raw = await readBody(req)
      const params = new URLSearchParams(raw)
      callCount += 1

      if (callCount === 1) {
        expect(params.get('grant_type')).toBe('client_credentials')
        expect(params.get('client_id')).toBe('env-client')
        expect(params.get('client_secret')).toBe('top-secret-client-secret')
        expect(params.get('scope')).toBe('read')
        expect(params.get('audience')).toBe('https://api.example.com')
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(
          JSON.stringify({
            access_token: 'cc-token-1',
            token_type: 'Bearer',
            expires_in: 3600,
            refresh_token: 'cc-refresh-1',
            scope: 'read',
          }),
        )
        return
      }

      expect(req.headers.authorization).toBe(
        `Basic ${Buffer.from('env-client:top-secret-client-secret').toString('base64')}`,
      )
      expect(params.get('grant_type')).toBe('refresh_token')
      expect(params.get('refresh_token')).toBe('cc-refresh-1')
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(
        JSON.stringify({
          access_token: 'cc-token-2',
          token_type: 'Bearer',
          expires_in: 7200,
        }),
      )
    })

    const fetchResult = await requestOAuth2Token({
      environmentId: 1,
      oauth2: {
        grantType: 'client_credentials',
        tokenUrl: `http://127.0.0.1:${port}/token`,
        clientId: '{{clientId}}',
        clientSecret: '{{clientSecret}}',
        scope: 'read',
        audience: 'https://api.example.com',
        clientAuth: 'body',
      },
    })

    expect(fetchResult.ok).toBe(true)
    expect(fetchResult.status?.hasToken).toBe(true)
    expect(fetchResult.status?.hasRefreshToken).toBe(true)
    expect(fetchResult.status?.tokenVariable).toBe('oauth2_access_token')
    expect(getHttpSession('/oauth2-runtime-test', 1).variables).toEqual({
      oauth2_access_token: 'cc-token-1',
    })

    const refreshResult = await requestOAuth2Token({
      environmentId: 1,
      refresh: true,
      oauth2: {
        grantType: 'client_credentials',
        tokenUrl: `http://127.0.0.1:${port}/token`,
        clientId: '{{clientId}}',
        clientSecret: '{{clientSecret}}',
        clientAuth: 'header',
      },
    })

    expect(refreshResult.ok).toBe(true)
    expect(refreshResult.status?.hasRefreshToken).toBe(true)
    expect(getHttpSession('/oauth2-runtime-test', 1).variables).toEqual({
      oauth2_access_token: 'cc-token-2',
    })

    const cleared = clearOAuth2Token('/oauth2-runtime-test', 1)
    expect(cleared.status.hasToken).toBe(false)
    expect(cleared.status.hasRefreshToken).toBe(false)
    expect(getHttpSession('/oauth2-runtime-test', 1).variables).toEqual({})
  })

  it('masks clientSecret when token endpoint returns an error containing it', async () => {
    const port = await startServer(async (_req, res) => {
      res.writeHead(401, { 'Content-Type': 'application/json' })
      res.end(
        JSON.stringify({
          error: 'invalid_client',
          error_description: 'Rejected secret top-secret-client-secret',
        }),
      )
    })

    const result = await requestOAuth2Token({
      environmentId: 1,
      oauth2: {
        grantType: 'client_credentials',
        tokenUrl: `http://127.0.0.1:${port}/token`,
        clientId: '{{clientId}}',
        clientSecret: '{{clientSecret}}',
      },
    })

    expect(result.ok).toBe(false)
    expect(result.error).toContain('invalid_client')
    expect(result.error).not.toContain('top-secret-client-secret')
  })

  it('completes Authorization Code + PKCE flow via loopback callback and verifies S256 challenge', async () => {
    let seenCodeChallenge = ''
    let seenVerifier = ''
    const port = await startServer(async (req, res) => {
      const raw = await readBody(req)
      const params = new URLSearchParams(raw)
      seenVerifier = params.get('code_verifier') ?? ''
      expect(params.get('grant_type')).toBe('authorization_code')
      expect(params.get('code')).toBe('auth-code-42')
      expect(params.get('client_id')).toBe('pkce-client')
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(
        JSON.stringify({
          access_token: 'pkce-token-1',
          token_type: 'Bearer',
          expires_in: 1800,
        }),
      )
    })

    const result = await requestOAuth2Token(
      {
        environmentId: 1,
        oauth2: {
          grantType: 'authorization_code_pkce',
          authUrl: 'https://auth.example.com/authorize',
          tokenUrl: `http://127.0.0.1:${port}/token`,
          clientId: 'pkce-client',
          scope: 'openid profile',
          tokenVariable: 'pkce_token',
        },
      },
      undefined,
      {
        openExternal: async (url) => {
          const parsed = new URL(url)
          expect(parsed.searchParams.get('response_type')).toBe('code')
          expect(parsed.searchParams.get('code_challenge_method')).toBe('S256')
          seenCodeChallenge = parsed.searchParams.get('code_challenge') ?? ''
          const callbackUrl = new URL(
            parsed.searchParams.get('redirect_uri') ?? '',
          )
          callbackUrl.searchParams.set('code', 'auth-code-42')
          callbackUrl.searchParams.set(
            'state',
            parsed.searchParams.get('state') ?? '',
          )
          const cbRes = await fetch(callbackUrl.toString())
          expect(cbRes.status).toBe(200)
        },
      },
    )

    expect(result.ok).toBe(true)
    expect(result.status?.tokenVariable).toBe('pkce_token')
    expect(seenVerifier.length).toBeGreaterThan(20)
    const expectedChallenge = createHash('sha256')
      .update(seenVerifier)
      .digest('base64url')
    expect(seenCodeChallenge).toBe(expectedChallenge)
    expect(getHttpSession('/oauth2-runtime-test', 1).variables.pkce_token).toBe(
      'pkce-token-1',
    )

    resetHttpSession()
    expect(
      getOAuth2TokenStatus('/oauth2-runtime-test', 1, 'pkce_token').hasToken,
    ).toBe(false)
  })

  it('rejects loopback PKCE callback on state mismatch and supports AbortSignal cancellation', async () => {
    const port = await startServer(async (_req, res) => {
      res.writeHead(200)
      res.end('{}')
    })

    const mismatch = await requestOAuth2Token(
      {
        environmentId: 1,
        oauth2: {
          grantType: 'authorization_code_pkce',
          authUrl: 'https://auth.example.com/authorize',
          tokenUrl: `http://127.0.0.1:${port}/token`,
          clientId: 'pkce-client',
        },
      },
      undefined,
      {
        openExternal: async (url) => {
          const parsed = new URL(url)
          const callbackUrl = new URL(
            parsed.searchParams.get('redirect_uri') ?? '',
          )
          callbackUrl.searchParams.set('code', 'evil-code')
          callbackUrl.searchParams.set('state', 'wrong-state')
          const cbRes = await fetch(callbackUrl.toString())
          expect(cbRes.status).toBe(400)
        },
      },
    )

    expect(mismatch.ok).toBe(false)
    expect(mismatch.error).toBe('HTTP_OAUTH2_STATE_MISMATCH')

    const controller = new AbortController()
    const cancelledPromise = requestOAuth2Token(
      {
        environmentId: 1,
        oauth2: {
          grantType: 'authorization_code_pkce',
          authUrl: 'https://auth.example.com/authorize',
          tokenUrl: `http://127.0.0.1:${port}/token`,
          clientId: 'pkce-client',
        },
      },
      controller.signal,
      {
        openExternal: async () => {
          controller.abort()
        },
      },
    )
    const cancelled = await cancelledPromise
    expect(cancelled.ok).toBe(false)
    expect(cancelled.error).toBe('HTTP_OAUTH2_CANCELLED')
  })

  it('completes Authorization Code + PKCE flow via masscode://oauth/callback deep link', async () => {
    const port = await startServer(async (req, res) => {
      const raw = await readBody(req)
      const params = new URLSearchParams(raw)
      expect(params.get('code')).toBe('deeplink-code-99')
      expect(params.get('redirect_uri')).toBe('masscode://oauth/callback')
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ access_token: 'deeplink-token' }))
    })

    const result = await requestOAuth2Token(
      {
        environmentId: 1,
        oauth2: {
          grantType: 'authorization_code_pkce',
          authUrl: 'https://auth.example.com/authorize',
          tokenUrl: `http://127.0.0.1:${port}/token`,
          clientId: 'pkce-client',
          redirectUri: 'masscode://oauth/callback',
        },
      },
      undefined,
      {
        openExternal: async (url) => {
          const parsed = new URL(url)
          const stateParam = parsed.searchParams.get('state') ?? ''
          expect(
            handleOAuth2DeepLink(
              `masscode://oauth/callback?code=deeplink-code-99&state=${encodeURIComponent(stateParam)}`,
            ),
          ).toBe(true)
        },
      },
    )

    expect(result.ok).toBe(true)
    expect(
      getHttpSession('/oauth2-runtime-test', 1).variables.oauth2_access_token,
    ).toBe('deeplink-token')
  })

  it('auto-fetches client_credentials token on executeHttpRequest without leaking secrets in history, and requires PKCE token beforehand', async () => {
    const port = await startServer(async (req, res) => {
      if (req.url === '/oauth/token') {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(
          JSON.stringify({
            access_token: 'auto-fetched-token',
            token_type: 'Bearer',
            expires_in: 3600,
          }),
        )
        return
      }
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ auth: req.headers.authorization }))
    })

    const ccExec = await executeHttpRequest({
      requestId: null,
      environmentId: 1,
      request: {
        method: 'GET',
        url: `http://127.0.0.1:${port}/api/me`,
        headers: [],
        query: [],
        bodyType: 'none',
        body: null,
        formData: [],
        auth: {
          type: 'oauth2',
          oauth2: {
            grantType: 'client_credentials',
            tokenUrl: `http://127.0.0.1:${port}/oauth/token`,
            clientId: '{{clientId}}',
            clientSecret: '{{clientSecret}}',
            headerPrefix: 'Token',
          },
        },
      },
    })

    expect(ccExec.status).toBe(200)
    expect(JSON.parse(ccExec.body)).toEqual({ auth: 'Token auto-fetched-token' })
    expect(ccExec.sessionNames).toContain('oauth2_access_token')
    expect(JSON.stringify(state.historyAppend.mock.calls)).not.toContain(
      'auto-fetched-token',
    )
    expect(JSON.stringify(state.historyAppend.mock.calls)).not.toContain(
      'top-secret-client-secret',
    )

    resetHttpSession()
    const pkceMissing = await executeHttpRequest({
      requestId: null,
      environmentId: 1,
      request: {
        method: 'GET',
        url: `http://127.0.0.1:${port}/api/me`,
        headers: [],
        query: [],
        bodyType: 'none',
        body: null,
        formData: [],
        auth: {
          type: 'oauth2',
          oauth2: {
            grantType: 'authorization_code_pkce',
            authUrl: 'https://auth.example.com/authorize',
            tokenUrl: `http://127.0.0.1:${port}/oauth/token`,
            clientId: 'pkce-client',
          },
        },
      },
    })

    expect(pkceMissing.status).toBeNull()
    expect(pkceMissing.error).toBe('HTTP_OAUTH2_TOKEN_REQUIRED')
  })

  it('blocks redirects on token endpoint, masks Basic credentials, and encodes RFC 6749 client credentials', async () => {
    const redirectTargetCalled = vi.fn()
    const targetPort = await startServer((_req, res) => {
      redirectTargetCalled()
      res.writeHead(200)
      res.end('{}')
    })
    const redirectPort = await startServer((_req, res) => {
      res.writeHead(307, { Location: `http://127.0.0.1:${targetPort}/stolen` })
      res.end()
    })

    const redirectAttempt = await requestOAuth2Token({
      environmentId: 1,
      oauth2: {
        grantType: 'client_credentials',
        tokenUrl: `http://127.0.0.1:${redirectPort}/token`,
        clientId: '{{clientId}}',
        clientSecret: '{{clientSecret}}',
      },
    })
    expect(redirectAttempt.ok).toBe(false)
    expect(redirectAttempt.error).toBe('HTTP 307')
    expect(redirectTargetCalled).not.toHaveBeenCalled()

    const basicId = 'client:with space'
    const basicSecret = 'sec:ret value'
    const expectedEncoded = Buffer.from(
      `${encodeURIComponent(basicId).replaceAll('%20', '+')}:${encodeURIComponent(basicSecret).replaceAll('%20', '+')}`,
    ).toString('base64')
    const basicPort = await startServer((req, res) => {
      expect(req.headers.authorization).toBe(`Basic ${expectedEncoded}`)
      res.writeHead(401, { 'Content-Type': 'application/json' })
      res.end(
        JSON.stringify({
          error: 'invalid_client',
          error_description: `Bad Basic ${expectedEncoded}`,
        }),
      )
    })

    const basicError = await requestOAuth2Token({
      environmentId: 1,
      oauth2: {
        grantType: 'client_credentials',
        tokenUrl: `http://127.0.0.1:${basicPort}/token`,
        clientId: basicId,
        clientSecret: basicSecret,
        clientAuth: 'header',
      },
    })
    expect(basicError.ok).toBe(false)
    expect(basicError.error).not.toContain(expectedEncoded)

    let receivedClientIdInBody = ''
    let receivedAuthHeader: string | undefined
    const publicPkcePort = await startServer(async (req, res) => {
      const params = new URLSearchParams(await readBody(req))
      receivedClientIdInBody = params.get('client_id') ?? ''
      receivedAuthHeader = req.headers.authorization
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ access_token: 'public-pkce-token' }))
    })
    const pkcePublic = await requestOAuth2Token(
      {
        environmentId: 1,
        oauth2: {
          grantType: 'authorization_code_pkce',
          authUrl: 'https://auth.example.com/authorize',
          tokenUrl: `http://127.0.0.1:${publicPkcePort}/token`,
          clientId: 'public-pkce-client',
          clientAuth: 'header',
        },
      },
      undefined,
      {
        openExternal: async (url) => {
          const parsed = new URL(url)
          const cb = new URL(parsed.searchParams.get('redirect_uri') ?? '')
          cb.searchParams.set('code', 'code-1')
          cb.searchParams.set('state', parsed.searchParams.get('state') ?? '')
          await fetch(cb.toString())
        },
      },
    )
    expect(pkcePublic.ok).toBe(true)
    expect(receivedAuthHeader).toBeUndefined()
    expect(receivedClientIdInBody).toBe('public-pkce-client')
  })

  it('rejects query/hash in redirectUri, maps EADDRINUSE, rejects deep-link state mismatch, interpolates tokenVariable, and preserves sessionNames on scripted failure', async () => {
    const queryRedirect = await requestOAuth2Token({
      environmentId: 1,
      oauth2: {
        grantType: 'authorization_code_pkce',
        authUrl: 'https://auth.example.com/authorize',
        tokenUrl: 'https://auth.example.com/token',
        clientId: 'pkce-client',
        redirectUri: 'http://127.0.0.1:4444/cb?extra=1',
      },
    })
    expect(queryRedirect.ok).toBe(false)
    expect(queryRedirect.error).toBe('HTTP_OAUTH2_INVALID_REDIRECT_URI')

    const busyPort = await startServer((_req, res) => {
      res.writeHead(200)
      res.end()
    })
    const busyAttempt = await requestOAuth2Token({
      environmentId: 1,
      oauth2: {
        grantType: 'authorization_code_pkce',
        authUrl: 'https://auth.example.com/authorize',
        tokenUrl: 'https://auth.example.com/token',
        clientId: 'pkce-client',
        redirectUri: `http://127.0.0.1:${busyPort}/cb`,
      },
    })
    expect(busyAttempt.ok).toBe(false)
    expect(busyAttempt.error).toBe('HTTP_OAUTH2_REDIRECT_PORT_IN_USE')

    const deepLinkMismatch = await requestOAuth2Token(
      {
        environmentId: 1,
        oauth2: {
          grantType: 'authorization_code_pkce',
          authUrl: 'https://auth.example.com/authorize',
          tokenUrl: 'https://auth.example.com/token',
          clientId: 'pkce-client',
          redirectUri: 'masscode://oauth/callback',
        },
      },
      undefined,
      {
        openExternal: async () => {
          handleOAuth2DeepLink(
            'masscode://oauth/callback?code=evil&state=wrong-state',
          )
        },
      },
    )
    expect(deepLinkMismatch.ok).toBe(false)
    expect(deepLinkMismatch.error).toBe('HTTP_OAUTH2_STATE_MISMATCH')

    const tokenPort = await startServer((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ access_token: 'templated-token' }))
    })
    const templatedFetch = await requestOAuth2Token({
      environmentId: 1,
      oauth2: {
        grantType: 'client_credentials',
        tokenUrl: `http://127.0.0.1:${tokenPort}/token`,
        clientId: '{{clientId}}',
        clientSecret: '{{clientSecret}}',
        tokenVariable: '{{clientId}}_token',
      },
    })
    expect(templatedFetch.ok).toBe(true)
    expect(templatedFetch.status?.tokenVariable).toBe('env-client_token')
    expect(
      getOAuth2TokenStatus('/oauth2-runtime-test', 1, '{{clientId}}_token')
        .hasToken,
    ).toBe(true)
    clearOAuth2Token('/oauth2-runtime-test', 1, '{{clientId}}_token')
    expect(
      getOAuth2TokenStatus('/oauth2-runtime-test', 1, '{{clientId}}_token')
        .hasToken,
    ).toBe(false)

    // Closed port triggers catch path in executeHttpRequest after OAuth2 token fetch succeeds.
    const deadServer = createServer()
    await new Promise<void>(resolve => deadServer.listen(0, '127.0.0.1', resolve))
    const deadPort = (deadServer.address() as { port: number }).port
    await new Promise<void>(resolve => deadServer.close(() => resolve()))

    const failedScripted = await executeHttpRequest({
      requestId: null,
      environmentId: 1,
      runtime: {
        version: 2,
        extractions: [],
        assertions: [],
        scripts: { preRequest: 'mc.variables.set("k", "v")', postResponse: '' },
      },
      request: {
        method: 'GET',
        url: `http://127.0.0.1:${deadPort}/down`,
        headers: [],
        query: [],
        bodyType: 'none',
        body: null,
        formData: [],
        auth: {
          type: 'oauth2',
          oauth2: {
            grantType: 'client_credentials',
            tokenUrl: `http://127.0.0.1:${tokenPort}/token`,
            clientId: '{{clientId}}',
            clientSecret: '{{clientSecret}}',
          },
        },
      },
    })
    expect(failedScripted.status).toBeNull()
    expect(failedScripted.sessionNames).toContain('oauth2_access_token')
  })
})
