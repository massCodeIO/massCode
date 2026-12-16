import os from 'node:os'
import path from 'node:path'
import fs from 'fs-extra'
import yaml from 'js-yaml'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { stateContentCacheByPath } from '../../../runtime/cache'
import { listEntryFirst } from '../../../runtime/shared/__tests__/listEntryFirst'
import {
  getFileAvailability,
  resetCloudFileExemptions,
  setDatalessProbeForTests,
} from '../../../runtime/shared/cloudFiles'
import { flushPendingStateWrites } from '../../../runtime/shared/stateWriter'
import { splitFrontmatter } from '../../runtime/parser'
import { getHttpPaths } from '../../runtime/paths'
import {
  ensureHttpStateFile,
  saveHttpStateImmediate,
} from '../../runtime/state'
import { getHttpRuntimeCache, resetHttpRuntimeCache } from '../../runtime/sync'
import { createHttpFoldersStorage } from '../folders'
import { createHttpHistoryStorage } from '../history'
import { createHttpRequestsStorage } from '../requests'

let tempVaultPath = ''

function makeSparsePlaceholder(absolutePath: string, size = 4096): void {
  fs.removeSync(absolutePath)
  const fd = fs.openSync(absolutePath, 'w')
  fs.ftruncateSync(fd, size)
  fs.closeSync(fd)
}

function mockMarkdownFilesAsZeroBlocks() {
  const statSync = fs.statSync.bind(fs)

  return vi.spyOn(fs, 'statSync').mockImplementation((filePath) => {
    const stats = statSync(filePath)

    if (
      typeof filePath === 'string'
      && filePath.endsWith('.md')
      && stats.size > 0
    ) {
      return Object.assign(stats, { blocks: 0 })
    }

    return stats
  })
}

vi.mock('electron-store', () => {
  class MockStore {
    private state: Record<string, unknown>

    constructor(options?: { defaults?: Record<string, unknown> }) {
      this.state = { ...(options?.defaults || {}) }
    }

    get(key?: string): unknown {
      if (!key) {
        return this.state
      }

      return key.split('.').reduce<unknown>((acc, segment) => {
        if (!acc || typeof acc !== 'object') {
          return undefined
        }

        return (acc as Record<string, unknown>)[segment]
      }, this.state)
    }

    set(key: string, value: unknown): void {
      const segments = key.split('.')
      let cursor: Record<string, unknown> = this.state

      for (let index = 0; index < segments.length - 1; index += 1) {
        const segment = segments[index]
        const next = cursor[segment]

        if (!next || typeof next !== 'object') {
          cursor[segment] = {}
        }

        cursor = cursor[segment] as Record<string, unknown>
      }

      cursor[segments[segments.length - 1]] = value
    }
  }

  return { default: MockStore }
})

vi.mock('electron', () => ({
  app: {
    getPath: () => os.tmpdir(),
  },
}))

vi.mock('../../../cloudDownloads', () => ({
  enqueueCloudDownload: vi.fn(),
  prioritizeCloudDownload: vi.fn(),
}))

vi.mock('../../../../../../store', () => ({
  store: {
    preferences: {
      get: (key: string) => {
        if (key === 'storage.vaultPath') {
          return tempVaultPath
        }

        return undefined
      },
    },
  },
}))

describe('http requests storage', () => {
  beforeEach(() => {
    tempVaultPath = fs.mkdtempSync(
      path.join(os.tmpdir(), 'http-requests-storage-'),
    )
    resetHttpRuntimeCache()
    ensureHttpStateFile(getHttpPaths(tempVaultPath))
  })

  afterEach(() => {
    setDatalessProbeForTests(null)
    resetCloudFileExemptions()
    resetHttpRuntimeCache()
    fs.removeSync(tempVaultPath)
    tempVaultPath = ''
    vi.useRealTimers()
    vi.clearAllMocks()
  })

  it('changes request signatures on app edits and skips trashed requests', () => {
    const requests = createHttpRequestsStorage()
    const { id } = requests.createRequest({ name: 'Signed', method: 'GET' })
    const trashed = requests.createRequest({ name: 'Trashed', method: 'GET' })
    requests.updateRequest(trashed.id, { isDeleted: 1 })
    resetHttpRuntimeCache()
    const initial = requests.getRequestSignatures!()
    expect([...initial.keys()]).toEqual([id])
    expect(initial.get(id)).toEqual({
      sig: expect.any(String),
      pendingCloudDownload: false,
    })
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 1000)
    requests.updateRequest(id, { description: 'Lists orders' })
    vi.restoreAllMocks()
    expect(requests.getRequestSignatures!().get(id)!.sig).not.toBe(
      initial.get(id)!.sig,
    )
  })

  it('migrates legacy history through the real state writer and survives a cold reload', () => {
    const requests = createHttpRequestsStorage()
    const { id } = requests.createRequest({
      name: 'QA upgrade',
      method: 'GET',
    })
    const paths = getHttpPaths(tempVaultPath)
    const { state } = getHttpRuntimeCache(paths)
    state.history = [
      {
        id: 1,
        requestId: id,
        method: 'GET',
        url: 'https://qa.invalid/upgrade',
        status: 200,
        durationMs: 5,
        sizeBytes: 10,
        requestedAt: 1,
      },
    ]
    saveHttpStateImmediate(paths, state)
    resetHttpRuntimeCache()
    const history = createHttpHistoryStorage()
    expect(history.getEntries()).toMatchObject([{ id: 1, requestId: id }])
    expect(
      yaml.load(fs.readFileSync(paths.statePath, 'utf8')),
    ).not.toHaveProperty('history')
    resetHttpRuntimeCache()
    expect(history.getEntries()).toMatchObject([{ id: 1, requestId: id }])
    expect(requests.getRequestById(id)?.name).toBe('QA upgrade')
  })

  it('keeps request and history owners isolated across A to B to A vault changes', () => {
    const vaultA = tempVaultPath
    const vaultB = fs.mkdtempSync(path.join(os.tmpdir(), 'http-vault-b-'))
    const requests = createHttpRequestsStorage()
    const history = createHttpHistoryStorage()
    const { id } = requests.createRequest({
      name: 'QA vault A',
      method: 'GET',
    })
    history.appendEntry({
      requestId: id,
      method: 'GET',
      url: 'https://qa.invalid/a',
      status: 200,
      durationMs: 1,
      sizeBytes: 0,
      requestedAt: 1,
    })
    try {
      resetHttpRuntimeCache()
      tempVaultPath = vaultB
      ensureHttpStateFile(getHttpPaths(vaultB))
      expect(requests.getRequests({})).toEqual([])
      expect(history.getEntries()).toEqual([])
      requests.createRequest({ name: 'QA vault B', method: 'POST' })
      resetHttpRuntimeCache()
      tempVaultPath = vaultA
      expect(requests.getRequests({}).map(request => request.name)).toEqual([
        'QA vault A',
      ])
      expect(history.getEntries()).toMatchObject([
        { url: 'https://qa.invalid/a' },
      ])
    }
    finally {
      tempVaultPath = vaultA
      fs.removeSync(vaultB)
    }
  })

  it('preserves GraphQL and incomplete variables through cold and indexed reloads', () => {
    const storage = createHttpRequestsStorage()
    const { id } = storage.createRequest({ name: 'GraphQL', method: 'POST' })
    const body = JSON.stringify({
      query: 'query Q { a }',
      variables: '{bad',
      operationName: 'Q',
    })
    storage.updateRequest(id, { bodyType: 'graphql', body })
    resetHttpRuntimeCache()
    expect(storage.getRequestById(id)).toMatchObject({
      bodyType: 'graphql',
      body,
    })
    flushPendingStateWrites()
    resetHttpRuntimeCache()
    expect(storage.getRequests({})[0].bodyType).toBe('graphql')
    expect(storage.getRequestById(id)?.body).toBe(body)
  })

  it('persists WebSocket type and message through cold and indexed reloads', () => {
    const storage = createHttpRequestsStorage()
    const { id } = storage.createRequest({
      name: 'Socket',
      protocol: 'websocket',
      url: 'ws://localhost:1234',
    })
    storage.updateRequest(id, { body: '{"hello":true}' })
    resetHttpRuntimeCache()
    expect(storage.getRequestById(id)).toMatchObject({
      protocol: 'websocket',
      body: '{"hello":true}',
    })
    flushPendingStateWrites()
    resetHttpRuntimeCache()
    expect(storage.getRequests({})[0].protocol).toBe('websocket')
    expect(storage.getRequestById(id)?.body).toBe('{"hello":true}')
    storage.updateRequest(id, { protocol: 'http' })
    resetHttpRuntimeCache()
    expect(storage.getRequestById(id)?.protocol).not.toBe('websocket')
  })

  it('keeps runtime in Markdown across rename, move, trash and hard delete', () => {
    const storage = createHttpRequestsStorage()
    const { id } = storage.createRequest({ name: 'Login' })
    const original = storage.getRequestById(id)!
    const rules = {
      version: 1 as const,
      extractions: [{ name: 'token', source: 'json' as const, path: '/token' }],
      assertions: [],
    }
    expect(original.runtimeState).toBe('ready')
    expect(original.runtime?.extractions).toEqual([])
    storage.updateRuntime(id, rules, original.runtimeRevision!)
    expect(
      splitFrontmatter(
        fs.readFileSync(
          path.join(getHttpPaths(tempVaultPath).httpRoot, original.filePath),
          'utf8',
        ),
      ).frontmatter.runtime,
    ).toEqual(rules)
    const folder = createHttpFoldersStorage().createFolder({ name: 'API' })
    storage.updateRequest(id, {
      name: 'Renamed',
      folderId: folder.id,
      isDeleted: 1,
    })
    expect(storage.getRequestById(id)?.runtime).toEqual(rules)
    storage.updateRequest(id, { isDeleted: 0 })
    expect(storage.getRequestById(id)?.runtime).toEqual(rules)
    expect(storage.getRequests()[0]).not.toHaveProperty('runtime')
    const deletedPath = storage.getRequestById(id)!.filePath
    storage.deleteRequest(id)
    expect(
      fs.existsSync(
        path.join(getHttpPaths(tempVaultPath).httpRoot, deletedPath),
      ),
    ).toBe(false)
  })

  it('round-trips list, range, regex and type assertions through YAML', () => {
    const storage = createHttpRequestsStorage()
    const { id } = storage.createRequest({ name: 'Operators' })
    const original = storage.getRequestById(id)!
    const rules = {
      version: 1 as const,
      extractions: [],
      assertions: [
        {
          name: 'list',
          source: 'status' as const,
          operator: 'in' as const,
          expected: [200, '201', null, false],
        },
        {
          name: 'range',
          source: 'status' as const,
          operator: 'between' as const,
          expected: [200, 299],
        },
        {
          name: 'regex',
          source: 'json' as const,
          operator: 'matches' as const,
          expected: '^\\d+$',
        },
        { name: 'type', source: 'json' as const, operator: 'isArray' as const },
      ],
    }
    storage.updateRuntime(id, rules, original.runtimeRevision!)
    const markdown = path.join(
      getHttpPaths(tempVaultPath).httpRoot,
      original.filePath,
    )
    expect(
      splitFrontmatter(fs.readFileSync(markdown, 'utf8')).frontmatter.runtime,
    ).toEqual(rules)
    expect(storage.getRequestById(id)?.runtime).toEqual(rules)
  })

  it('preserves unsupported and malformed inline runtime and blocks writes', () => {
    const storage = createHttpRequestsStorage()
    const { id } = storage.createRequest({ name: 'Runtime' })
    const request = storage.getRequestById(id)!
    const markdown = path.join(
      getHttpPaths(tempVaultPath).httpRoot,
      request.filePath,
    )
    const { frontmatter, body } = splitFrontmatter(
      fs.readFileSync(markdown, 'utf8'),
    )
    const rules = { version: 1 as const, extractions: [], assertions: [] }
    for (const [runtime, state] of [
      [{ version: 99, future: 'keep' }, 'unsupported'],
      [{ version: 2, assertions: 'invalid' }, 'invalid'],
    ] as const) {
      const source = `---\n${yaml.dump({ ...frontmatter, runtime })}---\n${body}`
      fs.writeFileSync(markdown, source)
      expect(storage.getRequestById(id)?.runtimeState).toBe(state)
      expect(() => storage.updateRuntime(id, rules, 'missing')).toThrow(
        'RUNTIME_UNAVAILABLE',
      )
      expect(fs.readFileSync(markdown, 'utf8')).toBe(source)
    }
  })

  it('does not overwrite runtime in a cloud request placeholder', () => {
    const storage = createHttpRequestsStorage()
    const { id } = storage.createRequest({ name: 'Cloud runtime' })
    const request = storage.getRequestById(id)!
    const markdown = path.join(
      getHttpPaths(tempVaultPath).httpRoot,
      request.filePath,
    )
    makeSparsePlaceholder(markdown)
    setDatalessProbeForTests(absolutePath => absolutePath === markdown)
    expect(storage.getRequestById(id)?.runtimeState).toBe('pending')
    expect(() =>
      storage.updateRuntime(
        id,
        { version: 1, extractions: [], assertions: [] },
        'missing',
      ),
    ).toThrow('CLOUD_FILE_NOT_DOWNLOADED')
    expect(fs.statSync(markdown).size).toBe(4096)
  })

  it('rejects stale editor revisions including inline runtime creation and deletion', () => {
    const storage = createHttpRequestsStorage()
    const { id } = storage.createRequest({ name: 'Revisions' })
    const initial = storage.getRequestById(id)!
    const markdown = path.join(
      getHttpPaths(tempVaultPath).httpRoot,
      initial.filePath,
    )
    const originalSource = fs.readFileSync(markdown, 'utf8')
    const rules = { version: 1 as const, extractions: [], assertions: [] }
    const first = storage.updateRuntime(id, rules, initial.runtimeRevision!)
    expect(first.runtimeRevision).toBe(
      storage.getRequestById(id)?.runtimeRevision,
    )
    expect(() => storage.updateRuntime(id, rules, 'missing')).toThrow(
      'RUNTIME_CONFLICT',
    )
    const parsed = splitFrontmatter(fs.readFileSync(markdown, 'utf8'))
    const external = `---\n${yaml.dump({
      ...parsed.frontmatter,
      runtime: {
        ...rules,
        extractions: [{ name: 'external', source: 'json', path: '' }],
      },
    })}---\n${parsed.body}`
    fs.writeFileSync(markdown, external)
    expect(() =>
      storage.updateRuntime(id, rules, first.runtimeRevision!),
    ).toThrow('RUNTIME_CONFLICT')
    expect(fs.readFileSync(markdown, 'utf8')).toBe(external)
    fs.writeFileSync(markdown, originalSource)
    expect(() =>
      storage.updateRuntime(id, rules, first.runtimeRevision!),
    ).toThrow('RUNTIME_CONFLICT')
    expect(fs.readFileSync(markdown, 'utf8')).toBe(originalSource)
  })

  it('does not hand out ids already taken by frontmatter on a cold sync', () => {
    const root = getHttpPaths(tempVaultPath).httpRoot
    // Порядок обхода не гарантирован; при алфавитном (как на APFS) файлы
    // без id встречаются раньше файлов с явными id.
    const fixtures: [string, number | null][] = [
      ['a-without-id.md', null],
      ['b-with-id-1.md', 1],
      ['c-with-id-2.md', 2],
      ['d-without-id.md', null],
    ]
    for (const [fileName, id] of fixtures) {
      fs.writeFileSync(
        path.join(root, fileName),
        `---\n${id === null ? '' : `id: ${id}\n`}name: ${fileName}\nmethod: GET\n---\n`,
        'utf8',
      )
    }

    const requests = createHttpRequestsStorage().getRequests()
    const idByFile = new Map(requests.map(item => [item.filePath, item.id]))

    expect(idByFile.get('b-with-id-1.md')).toBe(1)
    expect(idByFile.get('c-with-id-2.md')).toBe(2)

    const ids = requests.map(item => item.id)
    expect(ids).toHaveLength(4)
    expect(new Set(ids).size).toBe(4)

    for (const request of requests) {
      const { frontmatter } = splitFrontmatter(
        fs.readFileSync(path.join(root, request.filePath), 'utf8'),
      )
      expect(frontmatter.id).toBe(request.id)
    }
  })

  it('keeps indexed request ids and history when new files appear in an existing state', () => {
    const requests = createHttpRequestsStorage()
    const history = createHttpHistoryStorage()
    const alpha = requests.createRequest({ name: 'Alpha', method: 'GET' })
    const beta = requests.createRequest({ name: 'Beta', method: 'GET' })
    history.appendEntry({
      requestId: alpha.id,
      method: 'GET',
      url: 'https://qa.invalid/alpha',
      status: 200,
      durationMs: 1,
      sizeBytes: 0,
      requestedAt: 1,
    })
    flushPendingStateWrites()
    resetHttpRuntimeCache()

    const root = getHttpPaths(tempVaultPath).httpRoot
    const readSource = (filePath: string) =>
      fs.readFileSync(path.join(root, filePath), 'utf8')
    const existingFiles = [alpha.id, beta.id].map(
      id => requests.getRequestById(id)!.filePath,
    )
    fs.writeFileSync(
      path.join(root, 'c-without-id.md'),
      '---\nname: c-without-id.md\nmethod: GET\n---\n',
      'utf8',
    )
    // Каноничный файл: неполный frontmatter нормализуется полным сканом и
    // помешал бы проверить, что файл со свободным id не переписывается.
    fs.writeFileSync(
      path.join(root, 'd-free-id-50.md'),
      readSource(existingFiles[1]).replace(`id: ${beta.id}\n`, 'id: 50\n'),
      'utf8',
    )
    const unchangedFiles = [...existingFiles, 'd-free-id-50.md']
    const sourcesBefore = unchangedFiles.map(readSource)
    resetHttpRuntimeCache()

    const idByFile = new Map(
      requests.getRequests().map(item => [item.filePath, item.id]),
    )

    expect(idByFile.get(existingFiles[0])).toBe(alpha.id)
    expect(idByFile.get(existingFiles[1])).toBe(beta.id)
    expect(idByFile.get('d-free-id-50.md')).toBe(50)
    expect(idByFile.get('c-without-id.md')).toBe(51)
    expect(splitFrontmatter(readSource('c-without-id.md')).frontmatter.id).toBe(
      51,
    )
    expect(unchangedFiles.map(readSource)).toEqual(sourcesBefore)
    expect(fs.existsSync(path.join(root, '.history', String(alpha.id)))).toBe(
      true,
    )
    expect(history.getEntries()).toMatchObject([
      { requestId: alpha.id, url: 'https://qa.invalid/alpha' },
    ])
  })

  it('keeps id and history of a request renamed outside the app', () => {
    const requests = createHttpRequestsStorage()
    const history = createHttpHistoryStorage()
    const alpha = requests.createRequest({ name: 'Alpha', method: 'GET' })
    history.appendEntry({
      requestId: alpha.id,
      method: 'GET',
      url: 'https://qa.invalid/alpha',
      status: 200,
      durationMs: 1,
      sizeBytes: 0,
      requestedAt: 1,
    })
    flushPendingStateWrites()
    resetHttpRuntimeCache()

    const root = getHttpPaths(tempVaultPath).httpRoot
    const oldFilePath = requests.getRequestById(alpha.id)!.filePath
    const sourceBefore = fs.readFileSync(path.join(root, oldFilePath), 'utf8')
    fs.renameSync(path.join(root, oldFilePath), path.join(root, 'Renamed.md'))
    resetHttpRuntimeCache()

    const list = requests.getRequests()

    expect(list.find(item => item.filePath === 'Renamed.md')?.id).toBe(
      alpha.id,
    )
    expect(list.some(item => item.filePath === oldFilePath)).toBe(false)
    expect(fs.readFileSync(path.join(root, 'Renamed.md'), 'utf8')).toBe(
      sourceBefore,
    )
    expect(history.getEntries()).toMatchObject([{ requestId: alpha.id }])
    expect(fs.existsSync(path.join(root, '.history', String(alpha.id)))).toBe(
      true,
    )
  })

  it('hands out finite ids when the index has an entry without id', () => {
    const requests = createHttpRequestsStorage()
    const existing = requests.createRequest({
      name: 'Existing',
      method: 'GET',
    })
    flushPendingStateWrites()
    resetHttpRuntimeCache()

    const paths = getHttpPaths(tempVaultPath)
    const rawState = yaml.load(fs.readFileSync(paths.statePath, 'utf8')) as {
      requests: Record<string, unknown>[]
    }
    rawState.requests.push({ filePath: 'ghost.md' })
    fs.writeFileSync(paths.statePath, yaml.dump(rawState), 'utf8')
    stateContentCacheByPath.delete(paths.statePath)
    fs.writeFileSync(
      path.join(paths.httpRoot, 'new-without-id.md'),
      '---\nname: new-without-id.md\nmethod: GET\n---\n',
      'utf8',
    )
    resetHttpRuntimeCache()

    const created = requests
      .getRequests()
      .find(item => item.filePath === 'new-without-id.md')!

    expect(Number.isInteger(created.id)).toBe(true)
    expect(created.id).toBeGreaterThan(existing.id)
    expect(
      splitFrontmatter(
        fs.readFileSync(path.join(paths.httpRoot, created.filePath), 'utf8'),
      ).frontmatter.id,
    ).toBe(created.id)
    expect(
      Number.isFinite(getHttpRuntimeCache(paths).state.counters.requestId),
    ).toBe(true)
  })

  it('keeps runtime through cold and indexed sync and copying a Markdown request', () => {
    const storage = createHttpRequestsStorage()
    const { id } = storage.createRequest({ name: 'Portable' })
    const root = getHttpPaths(tempVaultPath).httpRoot
    const request = storage.getRequestById(id)!
    const rules = {
      version: 2 as const,
      assertions: [],
      extractions: [],
      scripts: { preRequest: 'mc.assert(true)', postResponse: '' },
    }
    storage.updateRuntime(id, rules, request.runtimeRevision!)
    flushPendingStateWrites()
    resetHttpRuntimeCache()
    expect(storage.getRequestById(id)?.runtime).toEqual(rules)
    flushPendingStateWrites()
    resetHttpRuntimeCache()
    expect(storage.getRequestById(id)?.runtime).toEqual(rules)
    const originalPath = path.join(root, request.filePath)
    const sourceBefore = fs.readFileSync(originalPath)
    fs.copyFileSync(originalPath, path.join(root, 'Copied.md'))
    flushPendingStateWrites()
    resetHttpRuntimeCache()
    // Копия идёт по обходу раньше оригинала: от захвата его id защищает
    // только резервирование id проиндексированных путей.
    const readdirSpy = listEntryFirst('Copied.md')
    try {
      const copied = storage
        .getRequests()
        .find(item => item.filePath === 'Copied.md')!
      expect(copied.id).not.toBe(id)
      expect(storage.getRequestById(copied.id)?.runtime).toEqual(rules)
      expect(storage.getRequestById(id)?.filePath).toBe(request.filePath)
    }
    finally {
      readdirSpy.mockRestore()
    }
    expect(fs.readFileSync(originalPath).equals(sourceBefore)).toBe(true)
  })

  it('preserves externally edited and unsupported inline runtime through metadata saves', () => {
    const storage = createHttpRequestsStorage()
    const { id } = storage.createRequest({ name: 'External runtime' })
    const request = storage.getRequestById(id)!
    const root = getHttpPaths(tempVaultPath).httpRoot
    const markdown = path.join(root, request.filePath)
    const before = splitFrontmatter(fs.readFileSync(markdown, 'utf8'))
    const future = { version: 99, scripts: { preRequest: 'future syntax' } }
    fs.writeFileSync(
      markdown,
      `---\n${yaml.dump({ ...before.frontmatter, runtime: future })}---\n${before.body}`,
    )
    storage.updateRequest(id, { name: 'Renamed future', isDeleted: 1 })
    const moved = storage.getRequestById(id)!
    expect(moved.runtimeState).toBe('unsupported')
    expect(
      splitFrontmatter(fs.readFileSync(path.join(root, moved.filePath), 'utf8'))
        .frontmatter.runtime,
    ).toEqual(future)
    expect(() =>
      storage.updateRuntime(
        id,
        { version: 1, assertions: [], extractions: [] },
        'missing',
      ),
    ).toThrow('RUNTIME_UNAVAILABLE')
  })

  it('updates and renames an app-written resident zero-block request', () => {
    const paths = getHttpPaths(tempVaultPath)
    setDatalessProbeForTests((_absolutePath, stats) => stats.size === 4096)
    const statSpy = mockMarkdownFilesAsZeroBlocks()

    try {
      const storage = createHttpRequestsStorage()
      const { id } = storage.createRequest({ name: 'Resident' })
      const sourcePath = path.join(paths.httpRoot, 'Resident.md')

      expect(() =>
        storage.updateRequest(id, {
          body: 'resident body',
          bodyType: 'text',
        }),
      ).not.toThrow()
      const move = vi.spyOn(fs, 'moveSync')
      expect(() =>
        storage.updateRequest(id, { name: 'Resident Renamed' }),
      ).not.toThrow()

      // Файл переносится, а не создаётся заново. Inode сравнивать нельзя:
      // атомарная запись после переноса заменяет файл новым.
      const targetPath = path.join(paths.httpRoot, 'Resident Renamed.md')
      expect(move).toHaveBeenCalledWith(sourcePath, targetPath, {
        overwrite: false,
      })
      move.mockRestore()
      expect(fs.pathExistsSync(sourcePath)).toBe(false)
      expect(fs.readFileSync(targetPath, 'utf8')).toContain('resident body')
      expect(getFileAvailability(targetPath).isCloudPlaceholder).toBe(false)
    }
    finally {
      statSpy.mockRestore()
    }
  })

  it('does not mark a trusted move when destination read fails', async () => {
    const paths = getHttpPaths(tempVaultPath)
    setDatalessProbeForTests(() => true)
    const statSpy = mockMarkdownFilesAsZeroBlocks()
    const storage = createHttpRequestsStorage()
    const { id } = storage.createRequest({ name: 'Read Source' })
    const targetPath = path.join(paths.httpRoot, 'Read Target.md')
    const cloudFiles = await import('../../../runtime/shared/cloudFiles')
    const markSpy = vi.spyOn(cloudFiles, 'markAppWrittenFileAsLocal')
    const readFileSync = fs.readFileSync.bind(fs)
    const readSpy = vi
      .spyOn(fs, 'readFileSync')
      .mockImplementation(
        (filePath, options?: Parameters<typeof fs.readFileSync>[1]) => {
          if (filePath === targetPath) {
            throw new Error('trusted destination read failed')
          }
          return readFileSync(filePath, options as never) as never
        },
      )

    try {
      expect(() => storage.updateRequest(id, { name: 'Read Target' })).toThrow(
        'trusted destination read failed',
      )
      expect(markSpy).not.toHaveBeenCalled()
      expect(fs.pathExistsSync(targetPath)).toBe(true)
    }
    finally {
      readSpy.mockRestore()
      markSpy.mockRestore()
      statSpy.mockRestore()
    }
  })

  it('does not mark a trusted move when destination write fails', async () => {
    const paths = getHttpPaths(tempVaultPath)
    setDatalessProbeForTests(() => true)
    const statSpy = mockMarkdownFilesAsZeroBlocks()
    const storage = createHttpRequestsStorage()
    const { id } = storage.createRequest({ name: 'Write Source' })
    const targetPath = path.join(paths.httpRoot, 'Write Target.md')
    const cloudFiles = await import('../../../runtime/shared/cloudFiles')
    const markSpy = vi.spyOn(cloudFiles, 'markAppWrittenFileAsLocal')
    const renameSync = fs.renameSync.bind(fs)
    const writeSpy = vi
      .spyOn(fs, 'renameSync')
      .mockImplementation((from, to) => {
        if (to === targetPath) {
          throw new Error('trusted destination write failed')
        }
        return renameSync(from, to)
      })

    try {
      expect(() => storage.updateRequest(id, { name: 'Write Target' })).toThrow(
        'trusted destination write failed',
      )
      expect(markSpy).not.toHaveBeenCalled()
      expect(fs.pathExistsSync(targetPath)).toBe(true)
    }
    finally {
      writeSpy.mockRestore()
      markSpy.mockRestore()
      statSpy.mockRestore()
    }
  })

  it('keeps a genuine placeholder unchanged when update or rename is attempted', () => {
    const paths = getHttpPaths(tempVaultPath)
    const storage = createHttpRequestsStorage()
    const { id } = storage.createRequest({ name: 'Cloud Placeholder' })
    const record = getHttpRuntimeCache(paths).requestById.get(id)!
    const sourcePath = path.join(paths.httpRoot, record.filePath)
    const targetPath = path.join(paths.httpRoot, 'Renamed Placeholder.md')

    makeSparsePlaceholder(sourcePath)
    resetCloudFileExemptions()
    setDatalessProbeForTests(() => true)
    const statSpy = mockMarkdownFilesAsZeroBlocks()
    const sourceBefore = fs.readFileSync(sourcePath)

    try {
      expect(() =>
        storage.updateRequest(id, { description: 'must not be written' }),
      ).toThrow('CLOUD_FILE_NOT_DOWNLOADED')
      expect(() =>
        storage.updateRequest(id, { name: 'Renamed Placeholder' }),
      ).toThrow('CLOUD_FILE_NOT_DOWNLOADED')

      expect(fs.readFileSync(sourcePath)).toEqual(sourceBefore)
      expect(fs.pathExistsSync(targetPath)).toBe(false)
      expect(storage.getRequests().find(item => item.id === id)?.name).toBe(
        'Cloud Placeholder',
      )
    }
    finally {
      statSpy.mockRestore()
    }
  })

  it('creates the resolved target when a rename source is missing', () => {
    const paths = getHttpPaths(tempVaultPath)
    const folders = createHttpFoldersStorage()
    const storage = createHttpRequestsStorage()
    const folder = folders.createFolder({ name: 'Target Folder' })
    const { id } = storage.createRequest({ name: 'Missing Source' })
    const record = getHttpRuntimeCache(paths).requestById.get(id)!
    const sourcePath = path.join(paths.httpRoot, record.filePath)
    const expectedFilePath = 'Target Folder/Missing Renamed.md'
    const targetPath = path.join(paths.httpRoot, expectedFilePath)

    fs.removeSync(sourcePath)

    expect(() =>
      storage.updateRequest(id, {
        folderId: folder.id,
        name: 'Missing Renamed',
      }),
    ).not.toThrow()

    const cache = getHttpRuntimeCache(paths)
    const updated = cache.requestById.get(id)!
    const indexEntry = cache.state.requests.find(item => item.id === id)
    expect(fs.pathExistsSync(sourcePath)).toBe(false)
    expect(fs.pathExistsSync(targetPath)).toBe(true)
    expect(updated.name).toBe('Missing Renamed')
    expect(updated.folderId).toBe(folder.id)
    expect(updated.filePath).toBe(expectedFilePath)
    expect(indexEntry?.filePath).toBe(expectedFilePath)
  })

  it('does not move a source that appears after missing-source preflight', () => {
    const paths = getHttpPaths(tempVaultPath)
    const storage = createHttpRequestsStorage()
    const { id } = storage.createRequest({ name: 'Late Source' })
    const cache = getHttpRuntimeCache(paths)
    const record = cache.requestById.get(id)!
    const indexEntry = cache.state.requests.find(item => item.id === id)!
    const sourcePath = path.join(paths.httpRoot, record.filePath)
    const targetPath = path.join(paths.httpRoot, 'Must Not Move.md')
    const originalPath = record.filePath
    const recordBefore = { ...record }
    const pathExistsSync = fs.pathExistsSync.bind(fs)
    let injected = false

    fs.removeSync(sourcePath)
    const existsSpy = vi
      .spyOn(fs, 'pathExistsSync')
      .mockImplementation((filePath) => {
        if (!injected && filePath === sourcePath) {
          injected = true
          fs.writeFileSync(sourcePath, 'late source', 'utf8')
          return true
        }
        return pathExistsSync(filePath)
      })

    try {
      expect(() =>
        storage.updateRequest(id, { name: 'Must Not Move' }),
      ).toThrow(
        'REQUEST_FILE_MOVE_FAILED:source appeared after missing-source preflight',
      )

      expect(fs.readFileSync(sourcePath, 'utf8')).toBe('late source')
      expect(fs.pathExistsSync(targetPath)).toBe(false)
      expect(record).toEqual(recordBefore)
      expect(indexEntry.filePath).toBe(originalPath)
    }
    finally {
      existsSpy.mockRestore()
    }
  })

  it('keeps record and index unchanged when a missing-source target appears', () => {
    const paths = getHttpPaths(tempVaultPath)
    const storage = createHttpRequestsStorage()
    const { id } = storage.createRequest({ name: 'Late Target Source' })
    const cache = getHttpRuntimeCache(paths)
    const record = cache.requestById.get(id)!
    const indexEntry = cache.state.requests.find(item => item.id === id)!
    const sourcePath = path.join(paths.httpRoot, record.filePath)
    const targetPath = path.join(paths.httpRoot, 'Late Target.md')
    const originalPath = record.filePath
    const recordBefore = { ...record }
    const pathExistsSync = fs.pathExistsSync.bind(fs)
    let targetChecks = 0

    fs.removeSync(sourcePath)
    const existsSpy = vi
      .spyOn(fs, 'pathExistsSync')
      .mockImplementation((filePath) => {
        if (filePath === targetPath) {
          targetChecks += 1
          if (targetChecks === 2) {
            fs.writeFileSync(targetPath, 'late target', 'utf8')
            return true
          }
        }
        return pathExistsSync(filePath)
      })

    try {
      expect(() => storage.updateRequest(id, { name: 'Late Target' })).toThrow(
        'REQUEST_FILE_MOVE_FAILED:target appeared after missing-source preflight',
      )

      expect(fs.pathExistsSync(sourcePath)).toBe(false)
      expect(fs.readFileSync(targetPath, 'utf8')).toBe('late target')
      expect(record).toEqual(recordBefore)
      expect(indexEntry.filePath).toBe(originalPath)
    }
    finally {
      existsSpy.mockRestore()
    }
  })

  // Два ресинка: первый скан дозаполняет индекс метаданных, второй строит
  // ленивые записи из индекса без чтения body/description.
  function resyncTwiceForLazyRequests() {
    resetHttpRuntimeCache()
    getHttpRuntimeCache(getHttpPaths(tempVaultPath))
    resetHttpRuntimeCache()
    return getHttpRuntimeCache(getHttpPaths(tempVaultPath))
  }

  it('materializes lazy body and description on getRequestById', () => {
    const storage = createHttpRequestsStorage()
    const { id } = storage.createRequest({ name: 'Lazy Read' })
    storage.updateRequest(id, {
      body: '{"payload":true}',
      bodyType: 'json',
      description: 'request docs',
    })

    const cache = resyncTwiceForLazyRequests()
    const lazyRecord = cache.requestById.get(id)
    expect(lazyRecord?.detailsPending).toBe(true)
    expect(lazyRecord?.body).toBeNull()
    expect(lazyRecord?.bodyType).toBe('json')

    const record = storage.getRequestById(id)
    expect(record?.body).toBe('{"payload":true}')
    expect(record?.description).toBe('request docs')
    expect(record?.detailsPending).toBeUndefined()
  })

  it('keeps request details lazy in list results', () => {
    const storage = createHttpRequestsStorage()
    const { id } = storage.createRequest({ name: 'List Read' })
    storage.updateRequest(id, { body: 'list-body', bodyType: 'json' })

    resyncTwiceForLazyRequests()

    // Список не требует body/description: записи остаются ленивыми, роут
    // срезает эти поля из ответа.
    const listed = storage.getRequests()
    const record = listed.find(request => request.id === id)
    expect(record?.detailsPending).toBe(true)
    expect(record?.body).toBeNull()
  })

  it('builds untouched requests from the index without reading files', () => {
    const storage = createHttpRequestsStorage()
    const { id } = storage.createRequest({ name: 'Frozen' })
    storage.updateRequest(id, { url: 'https://example.com' })

    resyncTwiceForLazyRequests()

    // Имя в файле меняется, но сигнатура индекса совпадает со stat: если
    // повторный скан отдаёт старое имя, файл действительно не читался.
    // Правка state.yaml имитирует внешнее изменение при выключенном
    // приложении: pending-запись сбрасывается, кэш содержимого чистится.
    const paths = getHttpPaths(tempVaultPath)
    const cacheBefore = getHttpRuntimeCache(paths)
    const filePath = cacheBefore.requestById.get(id)!.filePath
    const absolutePath = path.join(paths.httpRoot, filePath)
    fs.writeFileSync(
      absolutePath,
      fs.readFileSync(absolutePath, 'utf8').replace('Frozen', 'Hacked'),
      'utf8',
    )

    flushPendingStateWrites()
    const stats = fs.statSync(absolutePath)
    const persisted = yaml.load(fs.readFileSync(paths.statePath, 'utf8')) as {
      requests: { meta?: { mtimeMs: number, size: number } }[]
    }
    persisted.requests[0].meta!.mtimeMs = stats.mtimeMs
    persisted.requests[0].meta!.size = stats.size
    fs.writeFileSync(paths.statePath, yaml.dump(persisted), 'utf8')
    stateContentCacheByPath.delete(paths.statePath)

    resetHttpRuntimeCache()
    const cache = getHttpRuntimeCache(paths)
    const record = cache.requestById.get(id)

    expect(record?.name).toBe('Frozen')
    expect(record?.detailsPending).toBe(true)
  })

  it('lists cloud placeholder requests from index metadata', () => {
    const storage = createHttpRequestsStorage()
    const { id } = storage.createRequest({ name: 'Offloaded' })
    storage.updateRequest(id, { url: 'https://example.com' })

    resyncTwiceForLazyRequests()

    // Провайдер «выгрузил» файл: содержимое заменяется sparse-плейсхолдером
    // (size > 0, blocks 0), точная проверка dataless подменяется.
    const paths = getHttpPaths(tempVaultPath)
    const filePath = getHttpRuntimeCache(paths).requestById.get(id)!.filePath
    const absolutePath = path.join(paths.httpRoot, filePath)
    fs.removeSync(absolutePath)
    const fd = fs.openSync(absolutePath, 'w')
    fs.ftruncateSync(fd, 4096)
    fs.closeSync(fd)

    const stats = fs.statSync(absolutePath)
    if (stats.size === 0 || stats.blocks !== 0) {
      // На ФС без поддержки sparse-файлов сценарий невоспроизводим.
      return
    }
    setDatalessProbeForTests(() => true)

    resetHttpRuntimeCache()
    const listed = createHttpRequestsStorage().getRequests()
    const record = listed.find(request => request.id === id)

    // Недокачанный запрос виден в списке по метаданным индекса.
    expect(record?.pendingCloudDownload).toBe(true)
    expect(record?.name).toBe('Offloaded')
    expect(record?.url).toBe('https://example.com')
  })

  it('re-reads the file when index metadata misses bodyType', () => {
    const storage = createHttpRequestsStorage()
    const { id } = storage.createRequest({ name: 'No BodyType' })
    storage.updateRequest(id, { body: '{"x":1}', bodyType: 'json' })

    resyncTwiceForLazyRequests()

    // Внешне правленный .state.yaml потерял bodyType: битая meta не должна
    // ронять список — валидатор бракует запись, файл перечитывается.
    flushPendingStateWrites()
    const paths = getHttpPaths(tempVaultPath)
    const persisted = yaml.load(fs.readFileSync(paths.statePath, 'utf8')) as {
      requests: { meta?: { bodyType?: string } }[]
    }
    delete persisted.requests[0].meta!.bodyType
    fs.writeFileSync(paths.statePath, yaml.dump(persisted), 'utf8')
    stateContentCacheByPath.delete(paths.statePath)

    resetHttpRuntimeCache()
    const listed = createHttpRequestsStorage().getRequests()
    const record = listed.find(request => request.id === id)

    expect(record?.bodyType).toBe('json')
  })

  it('rejects updates when lazy details are unavailable', () => {
    const storage = createHttpRequestsStorage()
    const { id } = storage.createRequest({ name: 'Vanishing' })
    storage.updateRequest(id, { body: 'data', bodyType: 'json' })

    resyncTwiceForLazyRequests()

    // Файл недоступен: «принятая» правка молча потерялась бы при следующем
    // ресинке, поэтому мутация отклоняется до изменения кэша.
    const paths = getHttpPaths(tempVaultPath)
    const record = getHttpRuntimeCache(paths).requestById.get(id)!
    fs.removeSync(path.join(paths.httpRoot, record.filePath))

    expect(() => storage.updateRequest(id, { name: 'Renamed' })).toThrow(
      'CLOUD_FILE_NOT_DOWNLOADED',
    )
    expect(record.name).toBe('Vanishing')
  })

  it('keeps body intact when renaming a lazy request', () => {
    const storage = createHttpRequestsStorage()
    const { id } = storage.createRequest({ name: 'Lazy Rename' })
    storage.updateRequest(id, { body: 'keep me', bodyType: 'text' })

    resyncTwiceForLazyRequests()

    // Переименование сериализует запрос целиком: незагруженные body и
    // description должны дочитаться, а не затереться пустыми.
    storage.updateRequest(id, { name: 'Lazy Renamed' })

    const record = storage.getRequestById(id)
    expect(record?.body).toBe('keep me')

    const paths = getHttpPaths(tempVaultPath)
    const rawSource = fs.readFileSync(
      path.join(paths.httpRoot, record!.filePath),
      'utf8',
    )
    expect(rawSource).toContain('keep me')
  })

  it('sorts requests by name and updated date', () => {
    vi.useFakeTimers()

    const storage = createHttpRequestsStorage()

    vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'))
    const bravo = storage.createRequest({ name: 'Bravo' })

    vi.setSystemTime(new Date('2026-01-01T00:00:01.000Z'))
    const alpha = storage.createRequest({ name: 'Alpha' })

    vi.setSystemTime(new Date('2026-01-01T00:00:02.000Z'))
    storage.updateRequest(bravo.id, { description: 'Updated' })

    expect(
      storage
        .getRequests({ sort: 'name', order: 'ASC' })
        .map(request => request.id),
    ).toEqual([alpha.id, bravo.id])
    expect(
      storage
        .getRequests({ sort: 'updatedAt', order: 'DESC' })
        .map(request => request.id),
    ).toEqual([bravo.id, alpha.id])
  })

  it('keeps URL search and searchNameOnly behavior while sorting', () => {
    const storage = createHttpRequestsStorage()

    const urlMatch = storage.createRequest({
      name: 'Bravo',
      url: 'https://example.com/target',
    })
    storage.createRequest({
      name: 'Alpha',
      url: 'https://example.com/other',
    })
    const nameMatch = storage.createRequest({
      name: 'Target Request',
      url: 'https://example.com/other-target',
    })

    expect(
      storage
        .getRequests({ search: 'target', sort: 'name', order: 'ASC' })
        .map(request => request.id),
    ).toEqual([urlMatch.id, nameMatch.id])
    expect(
      storage
        .getRequests({
          search: 'target',
          searchNameOnly: 1,
          sort: 'name',
          order: 'ASC',
        })
        .map(request => request.id),
    ).toEqual([nameMatch.id])
  })

  it('persists oauth2 config in markdown frontmatter and strips unknown token fields on parse', () => {
    const storage = createHttpRequestsStorage()
    const created = storage.createRequest({
      name: 'OAuth2 Endpoint',
      method: 'GET',
      url: 'https://api.example.com/me',
    })

    storage.updateRequest(created.id, {
      auth: {
        type: 'oauth2',
        oauth2: {
          grantType: 'authorization_code_pkce',
          authUrl: 'https://auth.example.com/authorize',
          tokenUrl: 'https://auth.example.com/token',
          clientId: 'client-id',
          scope: 'read write',
          redirectUri: 'masscode://oauth/callback',
          clientAuth: 'header',
          headerPrefix: 'Token',
          tokenVariable: 'custom_oauth_token',
        },
      },
    })
    flushPendingStateWrites()

    const root = getHttpPaths(tempVaultPath).httpRoot
    const saved = storage.getRequestById(created.id)!
    const filePath = path.join(root, saved.filePath)
    const raw = fs.readFileSync(filePath, 'utf8')
    expect(raw).not.toContain('access_token')

    fs.writeFileSync(
      filePath,
      raw.replace(
        'tokenVariable: custom_oauth_token',
        'tokenVariable: custom_oauth_token\n    accessToken: leaked-token\n    refreshToken: leaked-refresh',
      ),
      'utf8',
    )
    resetHttpRuntimeCache()

    const reloaded = createHttpRequestsStorage().getRequestById(created.id)!
    expect(reloaded.auth).toEqual({
      type: 'oauth2',
      oauth2: {
        grantType: 'authorization_code_pkce',
        authUrl: 'https://auth.example.com/authorize',
        tokenUrl: 'https://auth.example.com/token',
        clientId: 'client-id',
        scope: 'read write',
        redirectUri: 'masscode://oauth/callback',
        clientAuth: 'header',
        headerPrefix: 'Token',
        tokenVariable: 'custom_oauth_token',
      },
    })
  })

  it('persists awsSigV4 config in markdown frontmatter and reloads it', () => {
    const storage = createHttpRequestsStorage()
    const created = storage.createRequest({
      name: 'AWS S3 GetObject',
      method: 'GET',
      url: 'https://s3.us-east-1.amazonaws.com/bucket/key',
    })

    const awsSigV4 = {
      accessKeyId: '{{AWS_ACCESS_KEY_ID}}',
      secretAccessKey: '{{AWS_SECRET_ACCESS_KEY}}',
      region: 'us-east-1',
      service: 's3',
      sessionToken: '{{AWS_SESSION_TOKEN}}',
    }

    storage.updateRequest(created.id, {
      auth: {
        type: 'awssigv4',
        awsSigV4,
      },
    })
    flushPendingStateWrites()
    resetHttpRuntimeCache()

    const reloaded = createHttpRequestsStorage().getRequestById(created.id)!
    expect(reloaded.auth).toEqual({
      type: 'awssigv4',
      awsSigV4,
    })
  })
})
