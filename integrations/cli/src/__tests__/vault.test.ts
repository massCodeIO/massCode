import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import yaml from 'js-yaml'
import { afterEach, describe, expect, it } from 'vitest'
import { CliConfigError } from '../errors'
import { prepareCliHttpRun } from '../vault'

const tempDirs: string[] = []

function createTempVault(state: Record<string, unknown>, files: Record<string, string>): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'masscode-cli-vault-'))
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

function makeRequestMd(frontmatter: Record<string, unknown>, description = ''): string {
  return `---\n${yaml.dump(frontmatter)}---\n${description}`
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

describe('prepareCliHttpRun', () => {
  it('orders requests by createdAt/id and child folders by orderIndex', () => {
    const vault = createTempVault(
      {
        version: 2,
        counters: { folderId: 3, requestId: 4, environmentId: 1 },
        folders: [
          { id: 1, name: 'auth', icon: null, parentId: null, isOpen: 1, orderIndex: 0, createdAt: 100, updatedAt: 100 },
          { id: 2, name: 'b-second', icon: null, parentId: 1, isOpen: 1, orderIndex: 2, createdAt: 101, updatedAt: 101 },
          { id: 3, name: 'a-first', icon: null, parentId: 1, isOpen: 1, orderIndex: 1, createdAt: 102, updatedAt: 102 },
        ],
        requests: [
          { id: 2, filePath: 'auth/second.md' },
          { id: 1, filePath: 'auth/first.md' },
          { id: 3, filePath: 'auth/b-second/step-b.md' },
          { id: 4, filePath: 'auth/a-first/step-a.md' },
          { id: 5, filePath: 'auth/deleted.md' },
          { id: 6, filePath: 'auth/socket.md' },
        ],
        environments: [
          { id: 1, name: 'staging', variables: { baseUrl: 'https://staging.example.test' }, createdAt: 1, updatedAt: 1 },
        ],
        activeEnvironmentId: null,
      },
      {
        'auth/second.md': makeRequestMd({ id: 2, name: 'Second', method: 'GET', url: '{{baseUrl}}/2', createdAt: 200 }),
        'auth/first.md': makeRequestMd({ id: 1, name: 'First', method: 'POST', url: '{{baseUrl}}/1', createdAt: 100 }),
        'auth/b-second/step-b.md': makeRequestMd({ id: 3, name: 'Step B', method: 'GET', url: '{{baseUrl}}/b', createdAt: 300 }),
        'auth/a-first/step-a.md': makeRequestMd({ id: 4, name: 'Step A', method: 'GET', url: '{{baseUrl}}/a', createdAt: 300 }),
        'auth/deleted.md': makeRequestMd({ id: 5, name: 'Deleted', method: 'GET', url: '{{baseUrl}}/del', isDeleted: 1, createdAt: 50 }),
        'auth/socket.md': makeRequestMd({ id: 6, name: 'Socket', protocol: 'websocket', method: 'GET', url: 'ws://localhost', createdAt: 50 }),
      },
    )

    const prepared = prepareCliHttpRun(
      {
        collection: 'http/auth/',
        vaultPath: vault,
        envName: 'staging',
        secrets: [{ name: 'apiSecret', envVar: 'TEST_SECRET' }],
        continueOnFailure: false,
        insecure: false,
        json: false,
      },
      { TEST_SECRET: 's3cr3t' },
    )

    expect(prepared.collection).toBe('auth')
    expect(prepared.environmentName).toBe('staging')
    expect(prepared.environmentVariables).toEqual({ baseUrl: 'https://staging.example.test' })
    expect(prepared.secretVariables).toEqual({ apiSecret: 's3cr3t' })
    expect(prepared.secretValues).toEqual(['s3cr3t'])
    expect(prepared.steps.map(s => s.name)).toEqual(['First', 'Second', 'Step A', 'Step B'])
    expect(prepared.steps.map(s => s.folderPath)).toEqual([
      'auth',
      'auth',
      'auth / a-first',
      'auth / b-second',
    ])
  })

  it('rejects missing, ambiguous, or empty collections and missing env/secrets', () => {
    const vault = createTempVault(
      {
        version: 2,
        folders: [
          { id: 1, name: 'empty', icon: null, parentId: null, isOpen: 1, orderIndex: 0, createdAt: 1, updatedAt: 1 },
          { id: 2, name: 'api', icon: null, parentId: null, isOpen: 1, orderIndex: 1, createdAt: 1, updatedAt: 1 },
        ],
        requests: [{ id: 1, filePath: 'api/ping.md' }],
        environments: [
          { id: 1, name: 'dup', variables: {}, createdAt: 1, updatedAt: 1 },
          { id: 2, name: 'dup', variables: {}, createdAt: 2, updatedAt: 2 },
        ],
      },
      {
        'api/ping.md': makeRequestMd({ id: 1, name: 'Ping', method: 'GET', url: 'https://example.test', createdAt: 1 }),
      },
    )

    expect(() =>
      prepareCliHttpRun({ collection: '../etc', vaultPath: vault, secrets: [], continueOnFailure: false, insecure: false, json: false }),
    ).toThrowError(CliConfigError)

    expect(() =>
      prepareCliHttpRun({ collection: 'missing', vaultPath: vault, secrets: [], continueOnFailure: false, insecure: false, json: false }),
    ).toThrowError(/was not found/)

    expect(() =>
      prepareCliHttpRun({ collection: 'empty', vaultPath: vault, secrets: [], continueOnFailure: false, insecure: false, json: false }),
    ).toThrowError(/no runnable HTTP requests/)

    expect(() =>
      prepareCliHttpRun({ collection: 'api', vaultPath: vault, envName: 'nope', secrets: [], continueOnFailure: false, insecure: false, json: false }),
    ).toThrowError(/was not found/)

    expect(() =>
      prepareCliHttpRun({ collection: 'api', vaultPath: vault, envName: 'dup', secrets: [], continueOnFailure: false, insecure: false, json: false }),
    ).toThrowError(/ambiguous/)

    expect(() =>
      prepareCliHttpRun(
        { collection: 'api', vaultPath: vault, secrets: [{ name: 'tok', envVar: 'MISSING_VAR' }], continueOnFailure: false, insecure: false, json: false },
        {},
      ),
    ).toThrowError(/MISSING_VAR/)
  })

  it('blocks symlink escapes and traversal in state.requests', () => {
    const outsideFile = path.join(os.tmpdir(), `masscode-outside-${Date.now()}.md`)
    fs.writeFileSync(outsideFile, makeRequestMd({ id: 1, name: 'Evil', method: 'GET', url: 'https://example.test' }))
    try {
      const vault = createTempVault(
        {
          version: 2,
          folders: [{ id: 1, name: 'api', icon: null, parentId: null, isOpen: 1, orderIndex: 0, createdAt: 1, updatedAt: 1 }],
          requests: [{ id: 1, filePath: 'api/leak.md' }],
          environments: [],
        },
        {},
      )
      fs.mkdirSync(path.join(vault, 'http', 'api'), { recursive: true })
      fs.symlinkSync(outsideFile, path.join(vault, 'http', 'api', 'leak.md'))

      expect(() =>
        prepareCliHttpRun({ collection: 'api', vaultPath: vault, secrets: [], continueOnFailure: false, insecure: false, json: false }),
      ).toThrowError(/resolves outside http directory/)
    }
    finally {
      fs.rmSync(outsideFile, { force: true })
    }
  })

  it('rejects unsupported v1 features during preflight (scripts, binary, multipart file, oauth2, invalid runtime)', () => {
    const baseState = {
      version: 2,
      folders: [{ id: 1, name: 'api', icon: null, parentId: null, isOpen: 1, orderIndex: 0, createdAt: 1, updatedAt: 1 }],
      requests: [{ id: 1, filePath: 'api/req.md' }],
      environments: [],
    }

    const requestScriptVault = createTempVault(baseState, {
      'api/req.md': makeRequestMd({
        id: 1,
        name: 'Scripted',
        method: 'GET',
        url: 'https://example.test',
        runtime: { version: 2, assertions: [], extractions: [], scripts: { preRequest: 'mc.test("x", () => {})', postResponse: '' } },
      }),
    })
    expect(() =>
      prepareCliHttpRun({ collection: 'api', vaultPath: requestScriptVault, secrets: [], continueOnFailure: false, insecure: false, json: false }),
    ).toThrowError(/JavaScript scripts/)

    const folderScriptVault = createTempVault(
      {
        version: 2,
        folders: [
          {
            id: 1,
            name: 'api',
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
              auth: { type: 'none' },
              runtime: {
                version: 2,
                assertions: [],
                extractions: [],
                scripts: { preRequest: '', postResponse: 'mc.env.set("a", "b")' },
              },
            },
          },
        ],
        requests: [{ id: 1, filePath: 'api/req.md' }],
        environments: [],
      },
      {
        'api/req.md': makeRequestMd({ id: 1, name: 'Plain', method: 'GET', url: 'https://example.test' }),
      },
    )
    expect(() =>
      prepareCliHttpRun({ collection: 'api', vaultPath: folderScriptVault, secrets: [], continueOnFailure: false, insecure: false, json: false }),
    ).toThrowError(/JavaScript scripts/)

    const binaryVault = createTempVault(baseState, {
      'api/req.md': makeRequestMd({ id: 1, name: 'Binary', method: 'POST', url: 'https://example.test', bodyType: 'binary', body: '/tmp/a.bin' }),
    })
    expect(() =>
      prepareCliHttpRun({ collection: 'api', vaultPath: binaryVault, secrets: [], continueOnFailure: false, insecure: false, json: false }),
    ).toThrowError(/binary file body/)

    const multipartFileVault = createTempVault(baseState, {
      'api/req.md': makeRequestMd({
        id: 1,
        name: 'Upload',
        method: 'POST',
        url: 'https://example.test',
        bodyType: 'multipart',
        formData: [{ key: 'file', value: '/tmp/a.txt', type: 'file' }],
      }),
    })
    expect(() =>
      prepareCliHttpRun({ collection: 'api', vaultPath: multipartFileVault, secrets: [], continueOnFailure: false, insecure: false, json: false }),
    ).toThrowError(/multipart file upload/)

    const oauth2Vault = createTempVault(baseState, {
      'api/req.md': makeRequestMd({
        id: 1,
        name: 'OAuth',
        method: 'GET',
        url: 'https://example.test',
        auth: { type: 'oauth2', oauth2: { grantType: 'client_credentials', tokenUrl: 'https://example.test/token' } },
      }),
    })
    expect(() =>
      prepareCliHttpRun({ collection: 'api', vaultPath: oauth2Vault, secrets: [], continueOnFailure: false, insecure: false, json: false }),
    ).toThrowError(/OAuth 2.0/)

    const badRuntimeVault = createTempVault(baseState, {
      'api/req.md': makeRequestMd({
        id: 1,
        name: 'UnsupportedRuntime',
        method: 'GET',
        url: 'https://example.test',
        runtime: { version: 99 },
      }),
    })
    expect(() =>
      prepareCliHttpRun({ collection: 'api', vaultPath: badRuntimeVault, secrets: [], continueOnFailure: false, insecure: false, json: false }),
    ).toThrowError(/invalid or unsupported runtime/)
  })

  it('rejects malformed, scalar, or array .state.yaml files as HTTP_STATE_INVALID', () => {
    for (const rawContent of ['', 'just-a-string\n', '- item1\n- item2\n', 'folders:\n  - id: bad\n']) {
      const root = fs.mkdtempSync(path.join(os.tmpdir(), 'masscode-cli-badstate-'))
      tempDirs.push(root)
      const httpRoot = path.join(root, 'http')
      fs.mkdirSync(httpRoot, { recursive: true })
      fs.writeFileSync(path.join(httpRoot, '.state.yaml'), rawContent, 'utf8')

      let thrown: unknown
      try {
        prepareCliHttpRun({
          collection: 'api',
          vaultPath: root,
          secrets: [],
          continueOnFailure: false,
          insecure: false,
          json: false,
        })
      }
      catch (error) {
        thrown = error
      }
      expect(thrown).toBeInstanceOf(CliConfigError)
      expect((thrown as CliConfigError).code).toBe('HTTP_STATE_INVALID')
    }
  })

  it('handles ..prefixed filenames, http/ collection paths, and ./ filePath entries', () => {
    const vault = createTempVault(
      {
        version: 2,
        folders: [
          { id: 1, name: 'http', icon: null, parentId: null, isOpen: 1, orderIndex: 0, createdAt: 1, updatedAt: 1 },
          { id: 2, name: 'auth', icon: null, parentId: 1, isOpen: 1, orderIndex: 0, createdAt: 2, updatedAt: 2 },
          { id: 3, name: 'api', icon: null, parentId: null, isOpen: 1, orderIndex: 1, createdAt: 3, updatedAt: 3 },
        ],
        requests: [
          { id: 1, filePath: 'http/auth/..notes.md' },
          { id: 2, filePath: './api/ping.md' },
        ],
        environments: [],
      },
      {
        'http/auth/..notes.md': makeRequestMd({ id: 1, name: 'DotDotNotes', method: 'GET', url: 'https://example.test', createdAt: 1 }),
        'api/ping.md': makeRequestMd({ id: 2, name: 'Ping', method: 'GET', url: 'https://example.test/ping', createdAt: 2 }),
      },
    )

    const nestedHttp = prepareCliHttpRun({
      collection: 'http/auth',
      vaultPath: vault,
      secrets: [],
      continueOnFailure: false,
      insecure: false,
      json: false,
    })
    expect(nestedHttp.collection).toBe('http/auth')
    expect(nestedHttp.steps.map(step => step.name)).toEqual(['DotDotNotes'])

    const prefixedApi = prepareCliHttpRun({
      collection: 'http/api',
      vaultPath: vault,
      secrets: [],
      continueOnFailure: false,
      insecure: false,
      json: false,
    })
    expect(prefixedApi.collection).toBe('api')
    expect(prefixedApi.steps.map(step => step.name)).toEqual(['Ping'])
  })

  it('rejects missing env secretKeys used in collection unless extracted earlier or unused', () => {
    const vault = createTempVault(
      {
        version: 2,
        folders: [
          { id: 1, name: 'sec', icon: null, parentId: null, isOpen: 1, orderIndex: 0, createdAt: 1, updatedAt: 1 },
          { id: 2, name: 'extracted', icon: null, parentId: null, isOpen: 1, orderIndex: 1, createdAt: 2, updatedAt: 2 },
          { id: 3, name: 'plain', icon: null, parentId: null, isOpen: 1, orderIndex: 2, createdAt: 3, updatedAt: 3 },
        ],
        requests: [
          { id: 1, filePath: 'sec/call.md' },
          { id: 2, filePath: 'extracted/step1.md' },
          { id: 3, filePath: 'extracted/step2.md' },
          { id: 4, filePath: 'plain/ping.md' },
        ],
        environments: [
          { id: 1, name: 'ci', variables: { baseUrl: 'https://example.test' }, secretKeys: ['apiToken', 'unusedSecret'], createdAt: 1, updatedAt: 1 },
        ],
      },
      {
        'sec/call.md': makeRequestMd({
          id: 1,
          name: 'Protected',
          method: 'GET',
          url: '{{baseUrl}}/items',
          auth: { type: 'bearer', token: '{{apiToken}}' },
          createdAt: 1,
        }),
        'extracted/step1.md': makeRequestMd({
          id: 2,
          name: 'Login',
          method: 'POST',
          url: '{{baseUrl}}/login',
          createdAt: 1,
          runtime: {
            version: 2,
            assertions: [],
            extractions: [{ name: 'apiToken', source: 'json', path: '/token' }],
          },
        }),
        'extracted/step2.md': makeRequestMd({
          id: 3,
          name: 'UseExtracted',
          method: 'GET',
          url: '{{baseUrl}}/items',
          auth: { type: 'bearer', token: '{{apiToken}}' },
          createdAt: 2,
        }),
        'plain/ping.md': makeRequestMd({
          id: 4,
          name: 'Ping',
          method: 'GET',
          url: '{{baseUrl}}/ping',
          createdAt: 1,
        }),
      },
    )

    let thrown: unknown
    try {
      prepareCliHttpRun({ collection: 'sec', vaultPath: vault, envName: 'ci', secrets: [], continueOnFailure: false, insecure: false, json: false })
    }
    catch (error) {
      thrown = error
    }
    expect(thrown).toBeInstanceOf(CliConfigError)
    expect((thrown as CliConfigError).code).toBe('SECRET_MISSING')

    // Unused secret in plain collection does not fail preflight.
    expect(
      prepareCliHttpRun({ collection: 'plain', vaultPath: vault, envName: 'ci', secrets: [], continueOnFailure: false, insecure: false, json: false }).steps,
    ).toHaveLength(1)

    // Secret extracted by step 1 before step 2 uses it does not fail preflight.
    expect(
      prepareCliHttpRun({ collection: 'extracted', vaultPath: vault, envName: 'ci', secrets: [], continueOnFailure: false, insecure: false, json: false }).steps,
    ).toHaveLength(2)
  })
})
