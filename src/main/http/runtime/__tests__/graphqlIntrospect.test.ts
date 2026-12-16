import type { RequestListener } from 'node:http'
import type { HttpGraphqlIntrospectPayload } from '../../../types/http'
import { Buffer } from 'node:buffer'
import { createServer } from 'node:http'
import { buildSchema, getIntrospectionQuery, graphqlSync } from 'graphql'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HTTP_SECRET_MASK } from '../../../../shared/httpVariables'
import { HttpCookieJar } from '../../cookies/jar'
import { introspectGraphqlSchema } from '../graphqlIntrospect'
import { resetHttpSession } from '../session'

const state = vi.hoisted(() => ({
  jar: null as unknown as HttpCookieJar,
  historyAppend: vi.fn(),
  activeEnvironmentId: 1 as number | null,
  savedRequest: null as {
    id: number
    folderId?: number | null
    pendingCloudDownload?: boolean
    runtimeState?: string
    runtime?: { transport?: Record<string, unknown> }
  } | null,
  environments: [
    {
      id: 1,
      name: 'Dev',
      variables: {
        host: '127.0.0.1',
      },
      secretKeys: ['apiToken'],
    },
  ],
  secrets: {
    1: { apiToken: 'super-secret-token' },
  } as Record<string, Record<string, string>>,
}))

vi.mock('../../cookies/store', () => ({ getHttpCookieJar: () => state.jar }))
vi.mock('../../secrets', () => ({
  getEnvironmentSecrets: (id: string) => state.secrets[id] ?? {},
}))
vi.mock('../../../storage/providers/markdown/runtime/paths', () => ({
  getVaultPath: () => '/graphql-introspect-test',
}))
vi.mock('../../../storage', () => ({
  useHttpStorage: () => ({
    environments: {
      getActiveEnvironmentId: () => state.activeEnvironmentId,
      getEnvironments: () => state.environments,
    },
    requests: {
      getRequestById: () => state.savedRequest,
    },
    history: {
      appendEntry: state.historyAppend,
    },
  }),
}))

const testSchema = buildSchema(`
  type User {
    id: ID!
    name: String!
  }
  type Query {
    user(id: ID!): User
  }
`)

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

function makePayload(
  url: string,
  overrides: Partial<HttpGraphqlIntrospectPayload> = {},
): HttpGraphqlIntrospectPayload {
  return {
    requestId: null,
    environmentId: 1,
    request: {
      method: 'GET',
      url,
      headers: [{ key: 'X-Custom', value: 'hello', enabled: true }],
      query: [{ key: 'version', value: '2', enabled: true }],
      auth: { type: 'bearer', token: '{{apiToken}}' },
      bodyType: 'graphql',
      body: JSON.stringify({ query: '{ user { id } }', variables: '{}', operationName: '' }),
      formData: [],
    },
    transport: { followRedirects: true, timeoutMs: 2000 },
    ...overrides,
  }
}

beforeEach(() => {
  state.jar = new HttpCookieJar()
  state.historyAppend.mockClear()
  state.activeEnvironmentId = 1
  state.savedRequest = null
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

describe('introspectGraphqlSchema', () => {
  it('sends POST introspection with interpolated URL, auth, headers and query without writing history', async () => {
    let captured: {
      method?: string
      url?: string
      headers?: Record<string, string | string[] | undefined>
      body?: string
    } = {}

    const port = await startServer((req, res) => {
      const chunks: Buffer[] = []
      req.on('data', chunk => chunks.push(chunk))
      req.on('end', () => {
        const body = Buffer.concat(chunks).toString('utf-8')
        captured = {
          method: req.method,
          url: req.url,
          headers: req.headers,
          body,
        }
        const parsed = JSON.parse(body) as { query: string }
        const result = graphqlSync({ schema: testSchema, source: parsed.query })
        res.statusCode = 200
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify(result))
      })
    })

    const result = await introspectGraphqlSchema(
      makePayload(`http://{{host}}:${port}/graphql`),
    )

    expect(result.ok).toBe(true)
    expect(result.status).toBe(200)
    expect(result.introspection?.__schema.queryType.name).toBe('Query')
    expect(captured.method).toBe('POST')
    expect(captured.url).toBe('/graphql?version=2')
    expect(captured.headers?.authorization).toBe('Bearer super-secret-token')
    expect(captured.headers?.['x-custom']).toBe('hello')
    expect(captured.headers?.['content-type']).toBe('application/json')
    expect(state.historyAppend).not.toHaveBeenCalled()
  })

  it('returns GraphQL error when introspection is disabled', async () => {
    const port = await startServer((_req, res) => {
      res.statusCode = 200
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify({ errors: [{ message: 'Introspection is disabled' }] }))
    })

    const result = await introspectGraphqlSchema(
      makePayload(`http://127.0.0.1:${port}/graphql`),
    )

    expect(result.ok).toBe(false)
    expect(result.error).toBe('Introspection is disabled')
  })

  it('masks secret values in error messages from HTTP responses', async () => {
    const port = await startServer((_req, res) => {
      res.statusCode = 401
      res.setHeader('Content-Type', 'application/json')
      res.end(
        JSON.stringify({
          errors: [{ message: 'Invalid token super-secret-token' }],
        }),
      )
    })

    const result = await introspectGraphqlSchema(
      makePayload(`http://127.0.0.1:${port}/graphql`),
    )

    expect(result.ok).toBe(false)
    expect(result.status).toBe(401)
    expect(result.error).toBe(`Invalid token ${HTTP_SECRET_MASK}`)
    expect(result.error).not.toContain('super-secret-token')
  })

  it('handles HTTP 500 without GraphQL error payload and invalid JSON', async () => {
    const port500 = await startServer((_req, res) => {
      res.statusCode = 500
      res.end('Internal Server Error')
    })
    const res500 = await introspectGraphqlSchema(
      makePayload(`http://127.0.0.1:${port500}/graphql`),
    )
    expect(res500.ok).toBe(false)
    expect(res500.error).toBe('HTTP 500')

    const portBadJson = await startServer((_req, res) => {
      res.statusCode = 200
      res.end('not json')
    })
    const resBadJson = await introspectGraphqlSchema(
      makePayload(`http://127.0.0.1:${portBadJson}/graphql`),
    )
    expect(resBadJson.ok).toBe(false)
    expect(resBadJson.error).toBe('GRAPHQL_INTROSPECTION_INVALID')
  })

  it.each([200, 400])(
    'falls back to legacy introspection query when server rejects extended fields with HTTP %i',
    async (errorStatus) => {
      const queries: string[] = []
      const port = await startServer((req, res) => {
        const chunks: Buffer[] = []
        req.on('data', chunk => chunks.push(chunk))
        req.on('end', () => {
          const { query } = JSON.parse(Buffer.concat(chunks).toString('utf-8')) as {
            query: string
          }
          queries.push(query)
          if (query.includes('inputValueDeprecation') || query.includes('isRepeatable')) {
            res.statusCode = errorStatus
            res.setHeader('Content-Type', 'application/json')
            res.end(
              JSON.stringify({
                errors: [{ message: 'Cannot query field "isRepeatable" on type "__Directive".' }],
              }),
            )
            return
          }
          const result = graphqlSync({ schema: testSchema, source: query })
          res.statusCode = 200
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify(result))
        })
      })

      const result = await introspectGraphqlSchema(
        makePayload(`http://127.0.0.1:${port}/graphql`),
      )
      expect(result.ok).toBe(true)
      expect(queries).toHaveLength(2)
      expect(queries[1]).not.toContain('isRepeatable')
    },
  )

  it('reports GRAPHQL_INTROSPECTION_TRUNCATED when body exceeds maxResponseBytes', async () => {
    const port = await startServer((_req, res) => {
      res.statusCode = 200
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify({ data: { __schema: { padding: 'x'.repeat(200) } } }))
    })

    const result = await introspectGraphqlSchema(
      makePayload(`http://127.0.0.1:${port}/graphql`, {
        transport: { maxResponseBytes: 32 },
      }),
    )
    expect(result.ok).toBe(false)
    expect(result.error).toBe('GRAPHQL_INTROSPECTION_TRUNCATED')
  })

  it('checks environment context and saved request readiness before sending', async () => {
    const contextMismatch = await introspectGraphqlSchema(
      makePayload('http://127.0.0.1:1/graphql', { environmentId: 999 }),
    )
    expect(contextMismatch).toMatchObject({
      ok: false,
      error: 'HTTP_CONTEXT_CHANGED',
    })

    state.savedRequest = {
      id: 7,
      pendingCloudDownload: true,
      runtimeState: 'ready',
    }
    const unavailable = await introspectGraphqlSchema(
      makePayload('http://127.0.0.1:1/graphql', { requestId: 7 }),
    )
    expect(unavailable).toMatchObject({
      ok: false,
      error: 'HTTP_RUNTIME_UNAVAILABLE',
    })
  })

  it('supports AbortSignal cancellation, timeouts, Basic auth masking, and restricted redirects', async () => {
    const abortController = new AbortController()
    abortController.abort()
    const cancelled = await introspectGraphqlSchema(
      makePayload('http://127.0.0.1:1/graphql'),
      abortController.signal,
    )
    expect(cancelled).toMatchObject({
      ok: false,
      error: 'GRAPHQL_INTROSPECTION_CANCELLED',
    })

    const slowPort = await startServer((_req, _res) => {
      // Never respond to trigger timeout.
    })
    const timedOut = await introspectGraphqlSchema(
      makePayload(`http://127.0.0.1:${slowPort}/graphql`, {
        transport: { timeoutMs: 60 },
      }),
    )
    expect(timedOut.ok).toBe(false)
    expect(timedOut.error).toBe('Timeout after 60ms')

    const basicPass = 'basic-pass-99'
    const basicB64 = Buffer.from(`alice:${basicPass}`).toString('base64')
    const authPort = await startServer((_req, res) => {
      res.statusCode = 401
      res.end(
        JSON.stringify({
          errors: [{ message: `Rejected ${basicPass} and ${basicB64}` }],
        }),
      )
    })
    const maskedBasic = await introspectGraphqlSchema(
      makePayload(`http://127.0.0.1:${authPort}/graphql`, {
        request: {
          method: 'POST',
          url: `http://127.0.0.1:${authPort}/graphql`,
          headers: [],
          query: [],
          auth: { type: 'basic', username: 'alice', password: basicPass },
          bodyType: 'graphql',
          body: '{}',
          formData: [],
        },
      }),
    )
    expect(maskedBasic.ok).toBe(false)
    expect(maskedBasic.error).not.toContain(basicPass)
    expect(maskedBasic.error).not.toContain(basicB64)
    expect(maskedBasic.error).toBe(
      `Rejected ${HTTP_SECRET_MASK} and ${HTTP_SECRET_MASK}`,
    )

    const redirectPort = await startServer((_req, res) => {
      res.statusCode = 302
      res.setHeader('Location', '/other')
      res.end()
    })
    // Restricted transport disables redirects unless explicitly enabled in requestTransport.
    const noRedirect = await introspectGraphqlSchema(
      makePayload(`http://127.0.0.1:${redirectPort}/graphql`, {
        transport: {},
      }),
    )
    expect(noRedirect.ok).toBe(false)
    expect(noRedirect.status).toBe(302)
    expect(noRedirect.error).toBe('HTTP 302')
  })

  it('auto-fetches OAuth 2.0 client_credentials token and masks clientSecret on introspection errors', async () => {
    const clientSecret = 'gql-oauth-secret-value'
    const basicB64 = Buffer.from(`gql-client:${clientSecret}`).toString('base64')
    const port = await startServer((req, res) => {
      if (req.url === '/oauth/token') {
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify({ access_token: 'gql-oauth-token' }))
        return
      }
      if (req.headers.authorization !== 'Token gql-oauth-token') {
        res.statusCode = 401
        res.end(
          JSON.stringify({
            errors: [{ message: `Unauthorized ${clientSecret} ${basicB64}` }],
          }),
        )
        return
      }
      res.setHeader('Content-Type', 'application/json')
      res.end(
        JSON.stringify(
          graphqlSync({
            schema: testSchema,
            source: getIntrospectionQuery(),
          }),
        ),
      )
    })

    const okResult = await introspectGraphqlSchema(
      makePayload(`http://127.0.0.1:${port}/graphql`, {
        request: {
          method: 'POST',
          url: `http://127.0.0.1:${port}/graphql`,
          headers: [],
          query: [],
          auth: {
            type: 'oauth2',
            oauth2: {
              grantType: 'client_credentials',
              tokenUrl: `http://127.0.0.1:${port}/oauth/token`,
              clientId: 'gql-client',
              clientSecret,
              headerPrefix: 'Token',
            },
          },
          bodyType: 'graphql',
          body: '{}',
          formData: [],
        },
      }),
    )
    expect(okResult.ok).toBe(true)

    const badAuthResult = await introspectGraphqlSchema(
      makePayload(`http://127.0.0.1:${port}/graphql`, {
        request: {
          method: 'POST',
          url: `http://127.0.0.1:${port}/graphql`,
          headers: [],
          query: [],
          auth: {
            type: 'oauth2',
            oauth2: {
              grantType: 'client_credentials',
              tokenUrl: `http://127.0.0.1:${port}/oauth/token`,
              clientId: 'gql-client',
              clientSecret,
              headerPrefix: 'Bearer',
            },
          },
          bodyType: 'graphql',
          body: '{}',
          formData: [],
        },
      }),
    )
    expect(badAuthResult.ok).toBe(false)
    expect(badAuthResult.error).not.toContain(clientSecret)
    expect(badAuthResult.error).not.toContain(basicB64)
  })

  it('signs GraphQL introspection POST requests with AWS SigV4', async () => {
    let seenHeaders: Record<string, string | string[] | undefined> = {}
    const port = await startServer((req, res) => {
      seenHeaders = req.headers
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(
        JSON.stringify(
          graphqlSync({
            schema: testSchema,
            source: getIntrospectionQuery(),
          }),
        ),
      )
    })

    const result = await introspectGraphqlSchema(
      makePayload(`http://127.0.0.1:${port}/graphql`, {
        request: {
          method: 'POST',
          url: `http://127.0.0.1:${port}/graphql`,
          headers: [],
          query: [],
          auth: {
            type: 'awssigv4',
            awsSigV4: {
              accessKeyId: 'AKIA-GQL',
              secretAccessKey: 'gql-secret-access-key',
              region: 'us-west-2',
              service: 'appsync',
            },
          },
          bodyType: 'graphql',
          body: '{}',
          formData: [],
        },
      }),
    )

    expect(result.ok).toBe(true)
    expect(String(seenHeaders.authorization)).toMatch(
      /^AWS4-HMAC-SHA256 Credential=AKIA-GQL\/\d{8}\/us-west-2\/appsync\/aws4_request, SignedHeaders=/,
    )
    expect(seenHeaders['x-amz-date']).toMatch(/^\d{8}T\d{6}Z$/)
    expect(seenHeaders['x-amz-content-sha256']).toMatch(/^[a-f0-9]{64}$/)
  })
})
