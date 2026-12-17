import { Buffer } from 'node:buffer'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import yaml from 'js-yaml'
import { afterEach, describe, expect, it } from 'vitest'
import { formatReportJson, formatReportText } from '../format'
import { runPreparedHttpCollection } from '../runner'
import { prepareCliHttpRun } from '../vault'

const tempDirs: string[] = []
const servers: http.Server[] = []

function createTempVault(state: Record<string, unknown>, files: Record<string, string>): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'masscode-cli-run-'))
  tempDirs.push(root)
  const httpRoot = path.join(root, 'http')
  fs.mkdirSync(httpRoot, { recursive: true })
  fs.writeFileSync(path.join(httpRoot, '.state.yaml'), yaml.dump(state), 'utf8')
  for (const [relPath, content] of Object.entries(files)) {
    const abs = path.join(httpRoot, relPath)
    fs.mkdirSync(path.dirname(abs), { recursive: true })
    fs.writeFileSync(abs, content, 'utf8')
  }
  return root
}

function makeRequestMd(frontmatter: Record<string, unknown>): string {
  return `---\n${yaml.dump(frontmatter)}---\n`
}

function hashDirectory(dir: string): Record<string, string> {
  const hashes: Record<string, string> = {}
  const walk = (current: string) => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const abs = path.join(current, entry.name)
      if (entry.isDirectory()) {
        walk(abs)
      }
      else if (entry.isFile()) {
        const rel = path.relative(dir, abs)
        hashes[rel] = createHash('sha256').update(fs.readFileSync(abs)).digest('hex')
      }
    }
  }
  walk(dir)
  return hashes
}

async function startServer(
  handler: (req: http.IncomingMessage, res: http.ServerResponse) => void,
): Promise<{ origin: string }> {
  const server = http.createServer(handler)
  servers.push(server)
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve())
  })
  const address = server.address() as { port: number }
  return { origin: `http://127.0.0.1:${address.port}` }
}

afterEach(async () => {
  while (servers.length > 0) {
    const server = servers.pop()!
    await new Promise<void>(resolve => server.close(() => resolve()))
  }
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

describe('runPreparedHttpCollection', () => {
  it('runs multi-step workflow with cookies, extraction, assertions, and leaves vault unchanged byte-for-byte', async () => {
    let seenAuth = ''
    let seenCookie = ''
    let seenSecretHeader = ''

    const { origin } = await startServer((req, res) => {
      if (req.url === '/login' && req.method === 'POST') {
        seenSecretHeader = String(req.headers['x-api-key'] ?? '')
        res.writeHead(200, {
          'content-type': 'application/json',
          'set-cookie': 'sid=cookie-abc; Path=/; HttpOnly',
        })
        res.end(JSON.stringify({ token: 'jwt-123' }))
        return
      }
      if (req.url === '/profile' && req.method === 'GET') {
        seenAuth = String(req.headers.authorization ?? '')
        seenCookie = String(req.headers.cookie ?? '')
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ user: 'alice', ok: true }))
        return
      }
      res.writeHead(404).end()
    })

    const vault = createTempVault(
      {
        version: 2,
        folders: [
          {
            id: 1,
            name: 'auth',
            icon: null,
            parentId: null,
            isOpen: 1,
            orderIndex: 0,
            createdAt: 1,
            updatedAt: 1,
            collectionConfig: {
              documentation: '',
              version: '',
              headers: [{ key: 'x-api-key', value: '{{ciKey}}' }],
              variables: [],
              auth: { type: 'none' },
              runtime: { version: 2, assertions: [], extractions: [] },
            },
          },
        ],
        requests: [
          { id: 1, filePath: 'auth/login.md' },
          { id: 2, filePath: 'auth/profile.md' },
        ],
        environments: [
          { id: 1, name: 'staging', variables: { baseUrl: origin }, secretKeys: ['ciKey'], createdAt: 1, updatedAt: 1 },
        ],
      },
      {
        'auth/login.md': makeRequestMd({
          id: 1,
          name: 'Login',
          method: 'POST',
          url: '{{baseUrl}}/login',
          createdAt: 10,
          runtime: {
            version: 2,
            assertions: [{ name: '200 OK', source: 'status', operator: 'eq', expected: 200 }],
            extractions: [{ name: 'authToken', source: 'json', path: '/token' }],
          },
        }),
        'auth/profile.md': makeRequestMd({
          id: 2,
          name: 'Profile',
          method: 'GET',
          url: '{{baseUrl}}/profile',
          auth: { type: 'bearer', token: '{{authToken}}' },
          createdAt: 20,
          runtime: {
            version: 2,
            assertions: [{ name: 'User is alice', source: 'json', path: '/user', operator: 'eq', expected: 'alice' }],
            extractions: [],
          },
        }),
      },
    )

    const beforeHashes = hashDirectory(vault)

    const prepared = prepareCliHttpRun(
      {
        collection: 'auth',
        vaultPath: vault,
        envName: 'staging',
        secrets: [{ name: 'ciKey', envVar: 'CI_SECRET_KEY' }],
        continueOnFailure: false,
        insecure: false,
        json: true,
      },
      { CI_SECRET_KEY: 'super-secret-ci-key' },
    )

    const report = await runPreparedHttpCollection(prepared, {
      continueOnFailure: false,
      insecure: false,
    })

    const afterHashes = hashDirectory(vault)
    expect(afterHashes).toEqual(beforeHashes)

    expect(seenSecretHeader).toBe('super-secret-ci-key')
    expect(seenAuth).toBe('Bearer jwt-123')
    expect(seenCookie).toBe('sid=cookie-abc')
    expect(report.state).toBe('passed')
    expect(report.summary).toEqual({ total: 2, passed: 2, failed: 0, skipped: 0 })

    const serialized = formatReportJson(report) + formatReportText(report)
    expect(serialized).not.toContain('super-secret-ci-key')
    expect(serialized).not.toContain('jwt-123')
    expect(serialized).not.toContain('cookie-abc')
  })

  it('supports GraphQL success/errors and AWS SigV4 signing', async () => {
    let awsAuthHeader = ''
    let gqlCall = 0

    const { origin } = await startServer((req, res) => {
      if (req.url === '/graphql') {
        gqlCall += 1
        res.writeHead(200, { 'content-type': 'application/json' })
        if (gqlCall === 1) {
          res.end(JSON.stringify({ data: { ping: 'pong' } }))
        }
        else {
          res.end(JSON.stringify({ data: null, errors: [{ message: 'boom' }] }))
        }
        return
      }
      if (req.url === '/aws') {
        awsAuthHeader = String(req.headers.authorization ?? '')
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ signed: true }))
        return
      }
      res.writeHead(404).end()
    })

    const vault = createTempVault(
      {
        version: 2,
        folders: [{ id: 1, name: 'suite', icon: null, parentId: null, isOpen: 1, orderIndex: 0, createdAt: 1, updatedAt: 1 }],
        requests: [
          { id: 1, filePath: 'suite/aws.md' },
          { id: 2, filePath: 'suite/gql-ok.md' },
          { id: 3, filePath: 'suite/gql-err.md' },
        ],
        environments: [{ id: 1, name: 'ci', variables: { baseUrl: origin }, createdAt: 1, updatedAt: 1 }],
      },
      {
        'suite/aws.md': makeRequestMd({
          id: 1,
          name: 'AWS Signed',
          method: 'GET',
          url: '{{baseUrl}}/aws',
          auth: {
            type: 'awssigv4',
            awsSigV4: {
              accessKeyId: 'AKIAEXAMPLE',
              secretAccessKey: '{{awsSecret}}',
              region: 'us-east-1',
              service: 'execute-api',
            },
          },
          createdAt: 10,
        }),
        'suite/gql-ok.md': makeRequestMd({
          id: 2,
          name: 'GraphQL OK',
          method: 'POST',
          url: '{{baseUrl}}/graphql',
          bodyType: 'graphql',
          body: JSON.stringify({ query: 'query Ping { ping }', variables: '{}', operationName: 'Ping' }),
          createdAt: 20,
        }),
        'suite/gql-err.md': makeRequestMd({
          id: 3,
          name: 'GraphQL Error',
          method: 'POST',
          url: '{{baseUrl}}/graphql',
          bodyType: 'graphql',
          body: JSON.stringify({ query: 'query Ping { ping }', variables: '{}', operationName: 'Ping' }),
          createdAt: 30,
        }),
      },
    )

    const prepared = prepareCliHttpRun(
      {
        collection: 'suite',
        vaultPath: vault,
        envName: 'ci',
        secrets: [{ name: 'awsSecret', envVar: 'AWS_SECRET' }],
        continueOnFailure: true,
        insecure: false,
        json: false,
      },
      { AWS_SECRET: 'top-secret-aws-key' },
    )

    const report = await runPreparedHttpCollection(prepared, {
      continueOnFailure: true,
      insecure: false,
    })

    expect(awsAuthHeader).toMatch(/^AWS4-HMAC-SHA256 Credential=AKIAEXAMPLE\//)
    expect(report.state).toBe('failed')
    expect(report.steps[0].state).toBe('passed')
    expect(report.steps[1]).toMatchObject({ state: 'passed', graphql: 'success' })
    expect(report.steps[2]).toMatchObject({ state: 'failed', graphql: 'errors' })
    expect(formatReportJson(report)).not.toContain('top-secret-aws-key')
  })

  it('stops on first failure by default, skips remaining steps, and handles timeouts and continueOnFailure', async () => {
    const { origin } = await startServer((req, res) => {
      if (req.url === '/slow') {
        setTimeout(() => {
          if (!res.destroyed) {
            res.writeHead(200).end('late')
          }
        }, 300)
        return
      }
      if (req.url === '/fail') {
        res.writeHead(500).end('err')
        return
      }
      res.writeHead(200).end('ok')
    })

    const vault = createTempVault(
      {
        version: 2,
        folders: [{ id: 1, name: 'flow', icon: null, parentId: null, isOpen: 1, orderIndex: 0, createdAt: 1, updatedAt: 1 }],
        requests: [
          { id: 1, filePath: 'flow/slow.md' },
          { id: 2, filePath: 'flow/after.md' },
        ],
        environments: [{ id: 1, name: 'ci', variables: { baseUrl: origin }, createdAt: 1, updatedAt: 1 }],
      },
      {
        'flow/slow.md': makeRequestMd({ id: 1, name: 'Slow', method: 'GET', url: '{{baseUrl}}/slow', createdAt: 10 }),
        'flow/after.md': makeRequestMd({ id: 2, name: 'After', method: 'GET', url: '{{baseUrl}}/ok', createdAt: 20 }),
      },
    )

    const prepared = prepareCliHttpRun({
      collection: 'flow',
      vaultPath: vault,
      envName: 'ci',
      secrets: [],
      continueOnFailure: false,
      insecure: false,
      timeoutMs: 40,
      json: false,
    })

    const stopReport = await runPreparedHttpCollection(prepared, {
      continueOnFailure: false,
      insecure: false,
      timeoutMs: 40,
    })
    expect(stopReport.state).toBe('failed')
    expect(stopReport.summary).toEqual({ total: 2, passed: 0, failed: 1, skipped: 1 })
    expect(stopReport.steps[0].error).toBe('Timeout after 40ms')
    expect(stopReport.steps[1].state).toBe('skipped')

    const continueReport = await runPreparedHttpCollection(prepared, {
      continueOnFailure: true,
      insecure: false,
      timeoutMs: 40,
    })
    expect(continueReport.summary).toEqual({ total: 2, passed: 1, failed: 1, skipped: 0 })
    expect(continueReport.steps[1].state).toBe('passed')
  })

  it('masks secret values in network errors and supports parallel runs across environments', async () => {
    const { origin } = await startServer((req, res) => {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ env: req.url }))
    })

    const errorVault = createTempVault(
      {
        version: 2,
        folders: [{ id: 1, name: 'net', icon: null, parentId: null, isOpen: 1, orderIndex: 0, createdAt: 1, updatedAt: 1 }],
        requests: [{ id: 1, filePath: 'net/bad.md' }],
        environments: [],
      },
      {
        'net/bad.md': makeRequestMd({
          id: 1,
          name: 'Bad Host',
          method: 'GET',
          url: 'http://{{secretHost}}.invalid/test',
          createdAt: 1,
        }),
      },
    )

    const preparedErr = prepareCliHttpRun(
      {
        collection: 'net',
        vaultPath: errorVault,
        secrets: [{ name: 'secretHost', envVar: 'SECRET_HOST' }],
        continueOnFailure: false,
        insecure: false,
        json: true,
      },
      { SECRET_HOST: 'internal-secret-host-9988' },
    )
    const errReport = await runPreparedHttpCollection(preparedErr, {
      continueOnFailure: false,
      insecure: false,
    })
    expect(errReport.state).toBe('failed')
    expect(errReport.steps[0].error).toBeTruthy()
    expect(formatReportJson(errReport)).not.toContain('internal-secret-host-9988')

    const parallelVault = createTempVault(
      {
        version: 2,
        folders: [{ id: 1, name: 'par', icon: null, parentId: null, isOpen: 1, orderIndex: 0, createdAt: 1, updatedAt: 1 }],
        requests: [{ id: 1, filePath: 'par/check.md' }],
        environments: [
          { id: 1, name: 'staging', variables: { baseUrl: origin, envTag: 'staging' }, createdAt: 1, updatedAt: 1 },
          { id: 2, name: 'prod', variables: { baseUrl: origin, envTag: 'prod' }, createdAt: 2, updatedAt: 2 },
        ],
      },
      {
        'par/check.md': makeRequestMd({
          id: 1,
          name: 'Check',
          method: 'GET',
          url: '{{baseUrl}}/{{envTag}}',
          createdAt: 1,
          runtime: {
            version: 2,
            assertions: [{ name: 'Status 200', source: 'status', operator: 'eq', expected: 200 }],
            extractions: [{ name: 'gotEnv', source: 'json', path: '/env' }],
          },
        }),
      },
    )

    const [stagingReport, prodReport] = await Promise.all([
      runPreparedHttpCollection(
        prepareCliHttpRun({ collection: 'par', vaultPath: parallelVault, envName: 'staging', secrets: [], continueOnFailure: false, insecure: false, json: true }),
        { continueOnFailure: false, insecure: false },
      ),
      runPreparedHttpCollection(
        prepareCliHttpRun({ collection: 'par', vaultPath: parallelVault, envName: 'prod', secrets: [], continueOnFailure: false, insecure: false, json: true }),
        { continueOnFailure: false, insecure: false },
      ),
    ])

    expect(stagingReport.environment).toBe('staging')
    expect(stagingReport.state).toBe('passed')
    expect(prodReport.environment).toBe('prod')
    expect(prodReport.state).toBe('passed')
  })

  it('masks extracted runVariables in network errors and honors --timeout over per-request transport.timeoutMs', async () => {
    const { origin } = await startServer((req, res) => {
      if (req.url === '/extract') {
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ secretSlug: 'extracted-host-7711' }))
        return
      }
      if (req.url === '/never-finish') {
        setTimeout(() => {
          if (!res.destroyed) {
            res.writeHead(200).end('ok')
          }
        }, 300)
        return
      }
      res.writeHead(404).end()
    })

    const leakVault = createTempVault(
      {
        version: 2,
        folders: [{ id: 1, name: 'leak', icon: null, parentId: null, isOpen: 1, orderIndex: 0, createdAt: 1, updatedAt: 1 }],
        requests: [
          { id: 1, filePath: 'leak/one.md' },
          { id: 2, filePath: 'leak/two.md' },
        ],
        environments: [{ id: 1, name: 'ci', variables: { baseUrl: origin }, createdAt: 1, updatedAt: 1 }],
      },
      {
        'leak/one.md': makeRequestMd({
          id: 1,
          name: 'Extract',
          method: 'GET',
          url: '{{baseUrl}}/extract',
          createdAt: 1,
          runtime: {
            version: 2,
            assertions: [],
            extractions: [{ name: 'secretSlug', source: 'json', path: '/secretSlug' }],
          },
        }),
        'leak/two.md': makeRequestMd({
          id: 2,
          name: 'FailWithExtracted',
          method: 'GET',
          url: 'http://{{secretSlug}}.invalid/check',
          createdAt: 2,
        }),
      },
    )

    const leakReport = await runPreparedHttpCollection(
      prepareCliHttpRun({ collection: 'leak', vaultPath: leakVault, envName: 'ci', secrets: [], continueOnFailure: false, insecure: false, json: true }),
      { continueOnFailure: false, insecure: false },
    )
    expect(leakReport.state).toBe('failed')
    expect(leakReport.steps[1].error).toBeTruthy()
    expect(formatReportJson(leakReport)).not.toContain('extracted-host-7711')

    const timeoutVault = createTempVault(
      {
        version: 2,
        folders: [{ id: 1, name: 'to', icon: null, parentId: null, isOpen: 1, orderIndex: 0, createdAt: 1, updatedAt: 1 }],
        requests: [{ id: 1, filePath: 'to/hang.md' }],
        environments: [{ id: 1, name: 'ci', variables: { baseUrl: origin }, createdAt: 1, updatedAt: 1 }],
      },
      {
        'to/hang.md': makeRequestMd({
          id: 1,
          name: 'InfiniteTransportTimeout',
          method: 'GET',
          url: '{{baseUrl}}/never-finish',
          createdAt: 1,
          runtime: {
            version: 2,
            assertions: [],
            extractions: [],
            transport: { timeoutMs: 0 },
          },
        }),
      },
    )

    const timeoutReport = await runPreparedHttpCollection(
      prepareCliHttpRun({ collection: 'to', vaultPath: timeoutVault, envName: 'ci', secrets: [], continueOnFailure: false, insecure: false, timeoutMs: 40, json: true }),
      { continueOnFailure: false, insecure: false, timeoutMs: 40 },
    )
    expect(timeoutReport.state).toBe('failed')
    expect(timeoutReport.steps[0].error).toBe('Timeout after 40ms')
  })

  it('supports inherited auth, basic, apikey (header/query), form-urlencoded, and text multipart bodies', async () => {
    const received: {
      url: string
      auth?: string
      apiKeyHeader?: string
      contentType?: string
      body: string
    }[] = []

    const { origin } = await startServer((req, res) => {
      const chunks: Buffer[] = []
      req.on('data', chunk => chunks.push(Buffer.from(chunk)))
      req.on('end', () => {
        received.push({
          url: req.url ?? '',
          auth: typeof req.headers.authorization === 'string' ? req.headers.authorization : undefined,
          apiKeyHeader: typeof req.headers['x-api-key'] === 'string' ? req.headers['x-api-key'] : undefined,
          contentType: typeof req.headers['content-type'] === 'string' ? req.headers['content-type'] : undefined,
          body: Buffer.concat(chunks).toString('utf8'),
        })
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ ok: true }))
      })
    })

    const vault = createTempVault(
      {
        version: 2,
        folders: [
          {
            id: 1,
            name: 'types',
            icon: null,
            parentId: null,
            isOpen: 1,
            orderIndex: 0,
            createdAt: 1,
            updatedAt: 1,
            collectionConfig: {
              documentation: '',
              version: '',
              headers: [],
              variables: [],
              auth: { type: 'bearer', token: 'inherited-tok' },
              runtime: { version: 2, assertions: [], extractions: [] },
            },
          },
        ],
        requests: [
          { id: 1, filePath: 'types/inherit.md' },
          { id: 2, filePath: 'types/basic-form.md' },
          { id: 3, filePath: 'types/apikey-header.md' },
          { id: 4, filePath: 'types/apikey-query-multipart.md' },
        ],
        environments: [{ id: 1, name: 'ci', variables: { baseUrl: origin }, createdAt: 1, updatedAt: 1 }],
      },
      {
        'types/inherit.md': makeRequestMd({
          id: 1,
          name: 'Inherit',
          method: 'GET',
          url: '{{baseUrl}}/inherit',
          auth: { type: 'inherit' },
          createdAt: 1,
        }),
        'types/basic-form.md': makeRequestMd({
          id: 2,
          name: 'BasicForm',
          method: 'POST',
          url: '{{baseUrl}}/form',
          auth: { type: 'basic', username: 'bob', password: 'pw' },
          bodyType: 'form-urlencoded',
          formData: [{ key: 'grant', value: 'client credentials', type: 'text' }],
          createdAt: 2,
        }),
        'types/apikey-header.md': makeRequestMd({
          id: 3,
          name: 'ApiKeyHeader',
          method: 'GET',
          url: '{{baseUrl}}/key-hdr',
          auth: { type: 'apikey', in: 'header', key: 'x-api-key', value: 'hdr-secret' },
          createdAt: 3,
        }),
        'types/apikey-query-multipart.md': makeRequestMd({
          id: 4,
          name: 'ApiKeyQueryMultipart',
          method: 'POST',
          url: '{{baseUrl}}/multipart',
          auth: { type: 'apikey', in: 'query', key: 'token', value: 'qry-secret' },
          bodyType: 'multipart',
          formData: [{ key: 'note', value: 'hello world', type: 'text' }],
          createdAt: 4,
        }),
      },
    )

    const report = await runPreparedHttpCollection(
      prepareCliHttpRun({ collection: 'types', vaultPath: vault, envName: 'ci', secrets: [], continueOnFailure: false, insecure: false, json: true }),
      { continueOnFailure: false, insecure: false },
    )

    expect(report.state).toBe('passed')
    expect(received[0].auth).toBe('Bearer inherited-tok')
    expect(received[1].auth).toBe(`Basic ${Buffer.from('bob:pw').toString('base64')}`)
    expect(received[1].contentType).toContain('application/x-www-form-urlencoded')
    expect(received[1].body).toBe('grant=client%20credentials')
    expect(received[2].apiKeyHeader).toBe('hdr-secret')
    expect(received[3].url).toBe('/multipart?token=qry-secret')
    expect(received[3].contentType).toContain('multipart/form-data; boundary=')
    expect(received[3].body).toContain('name="note"')
    expect(received[3].body).toContain('hello world')
  })
})
