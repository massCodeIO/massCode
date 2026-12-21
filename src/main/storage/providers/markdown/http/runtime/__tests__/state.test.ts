import type { Stats } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import fs from 'fs-extra'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  pendingStateWriteByPath,
  stateContentCacheByPath,
} from '../../../runtime/cache'
import {
  resetCloudFileExemptions,
  setDatalessProbeForTests,
} from '../../../runtime/shared/cloudFiles'
import { resetStateWriter } from '../../../runtime/shared/stateWriter'
import {
  createDefaultHttpState,
  loadHttpState,
  saveHttpStateImmediate,
} from '../state'
import { resetHttpRuntimeCache, syncHttpRuntimeWithDisk } from '../sync'

vi.mock('../../../cloudDownloads', () => ({
  enqueueCloudDownload: vi.fn(),
  prioritizeCloudDownload: vi.fn(),
}))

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
      return this.state[key]
    }

    set(key: string, value: unknown): void {
      this.state[key] = value
    }
  }

  return { default: MockStore }
})

vi.mock('electron', () => ({
  app: {
    getPath: () => os.tmpdir(),
  },
}))

const tempDirs: string[] = []

afterEach(() => {
  resetHttpRuntimeCache()
  resetStateWriter()
  resetCloudFileExemptions()
  setDatalessProbeForTests(null)
  vi.restoreAllMocks()
  for (const dir of tempDirs.splice(0)) {
    fs.removeSync(dir)
  }
})

describe('saveHttpStateImmediate', () => {
  it.each(['[{ id: 1, requestId: null }]', '{ damaged: true }'])(
    'preserves legacy history before the history store is opened: %s',
    (history) => {
      const httpRoot = fs.mkdtempSync(
        path.join(os.tmpdir(), 'http-state-legacy-'),
      )
      tempDirs.push(httpRoot)
      const paths = { httpRoot, statePath: path.join(httpRoot, '.state.yaml') }
      fs.writeFileSync(paths.statePath, `version: 2\nhistory: ${history}\n`)
      const state = loadHttpState(paths)
      const source = state.history
      state.activeEnvironmentId = 2
      saveHttpStateImmediate(paths, state)
      expect(loadHttpState(paths).history).toEqual(source)
      expect(loadHttpState(paths).activeEnvironmentId).toBe(2)
    },
  )

  it('rejects an unresolved cloud-placeholder flush', () => {
    const httpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'http-state-'))
    tempDirs.push(httpRoot)
    const statePath = path.join(httpRoot, '.state.yaml')
    fs.writeFileSync(statePath, 'cloud state', 'utf8')

    const statSync = fs.statSync.bind(fs)
    vi.spyOn(fs, 'statSync').mockImplementation((filePath) => {
      const stats = statSync(filePath)
      return filePath === statePath
        ? (Object.assign(stats, { blocks: 0 }) as Stats)
        : stats
    })
    setDatalessProbeForTests(() => true)

    expect(() =>
      saveHttpStateImmediate({ httpRoot, statePath }, createDefaultHttpState()),
    ).toThrow('HTTP_STATE_FLUSH_UNRESOLVED')
    expect(pendingStateWriteByPath.has(statePath)).toBe(true)
    expect(fs.readFileSync(statePath, 'utf8')).toBe('cloud state')
  })

  it('bypasses stale cached content in loadHttpState and tolerates malformed YAML', () => {
    const httpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'http-state-cache-'))
    tempDirs.push(httpRoot)
    const paths = { httpRoot, statePath: path.join(httpRoot, '.state.yaml') }
    fs.writeFileSync(paths.statePath, 'version: 2\nactiveEnvironmentId: 1\n')
    expect(loadHttpState(paths).activeEnvironmentId).toBe(1)

    // External update on disk while stateContentCacheByPath still holds old YAML
    stateContentCacheByPath.set(
      paths.statePath,
      'version: 2\nactiveEnvironmentId: 1\n',
    )
    fs.writeFileSync(paths.statePath, 'version: 2\nactiveEnvironmentId: 42\n')
    expect(loadHttpState(paths).activeEnvironmentId).toBe(42)

    fs.writeFileSync(paths.statePath, ': : [invalid yaml')
    expect(loadHttpState(paths).activeEnvironmentId).toBeNull()
  })

  it('stores post-writeback stats when reconcileRequests assigns a missing request id', () => {
    const httpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'http-state-stats-'))
    tempDirs.push(httpRoot)
    const paths = { httpRoot, statePath: path.join(httpRoot, '.state.yaml') }
    const requestPath = path.join(httpRoot, 'Ping.md')
    fs.writeFileSync(
      requestPath,
      '---\nname: Ping\nmethod: GET\nurl: https://example.com\n---\n',
      'utf8',
    )

    const cache = syncHttpRuntimeWithDisk(paths)
    const entry = cache.state.requests.find(item => item.filePath === 'Ping.md')!
    const actualStats = fs.statSync(requestPath)

    expect(entry.id).toBeGreaterThan(0)
    expect(entry.meta?.size).toBe(actualStats.size)
    expect(entry.meta?.mtimeMs).toBe(actualStats.mtimeMs)
  })
})
