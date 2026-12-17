import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import yaml from 'js-yaml'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'

const cliEntry = path.resolve(__dirname, '../../dist/cli.js')
const buildScript = path.resolve(__dirname, '../../scripts/build.mjs')
const tempDirs: string[] = []
const servers: http.Server[] = []

function runBuiltCli(args: string[], env: NodeJS.ProcessEnv = {}): Promise<{ code: number | null, stdout: string, stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [cliEntry, ...args], {
      env: { ...process.env, ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', (chunk) => {
      stdout += String(chunk)
    })
    child.stderr.on('data', (chunk) => {
      stderr += String(chunk)
    })
    child.on('error', reject)
    child.on('close', code => resolve({ code, stdout, stderr }))
  })
}

function createVault(statusExpected: number, origin: string): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'masscode-cli-smoke-'))
  tempDirs.push(root)
  const httpRoot = path.join(root, 'http')
  fs.mkdirSync(path.join(httpRoot, 'smoke'), { recursive: true })
  fs.writeFileSync(
    path.join(httpRoot, '.state.yaml'),
    yaml.dump({
      version: 2,
      folders: [{ id: 1, name: 'smoke', icon: null, parentId: null, isOpen: 1, orderIndex: 0, createdAt: 1, updatedAt: 1 }],
      requests: [{ id: 1, filePath: 'smoke/ping.md' }],
      environments: [{ id: 1, name: 'ci', variables: { baseUrl: origin }, createdAt: 1, updatedAt: 1 }],
    }),
    'utf8',
  )
  fs.writeFileSync(
    path.join(httpRoot, 'smoke', 'ping.md'),
    `---\n${yaml.dump({
      id: 1,
      name: 'Ping',
      method: 'GET',
      url: '{{baseUrl}}/ping',
      createdAt: 1,
      runtime: {
        version: 2,
        assertions: [{ name: 'Expected status', source: 'status', operator: 'eq', expected: statusExpected }],
        extractions: [],
      },
    })}---\n`,
    'utf8',
  )
  return root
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

describe('built dist/cli.js smoke tests', () => {
  beforeAll(() => {
    if (!fs.existsSync(cliEntry)) {
      execFileSync(process.execPath, [buildScript], { stdio: 'inherit' })
    }
  })

  it('bundles without electron or electron-store references', () => {
    const bundle = fs.readFileSync(cliEntry, 'utf8')
    expect(bundle).not.toMatch(/['"]electron['"]/)
    expect(bundle).not.toContain('electron-store')
  })

  it('returns exit codes 0, 1, and 2 with clean stdout/stderr', async () => {
    const server = http.createServer((_req, res) => {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ ok: true }))
    })
    servers.push(server)
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', () => resolve()))
    const origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`

    const passVault = createVault(200, origin)
    const passRes = await runBuiltCli(['http', 'run', 'smoke', '--vault', passVault, '--env', 'ci', '--json'])
    expect(passRes.code).toBe(0)
    expect(passRes.stderr).toBe('')
    const passJson = JSON.parse(passRes.stdout)
    expect(passJson).toMatchObject({
      version: 1,
      state: 'passed',
      collection: 'smoke',
      environment: 'ci',
      summary: { total: 1, passed: 1, failed: 0, skipped: 0 },
    })

    const failVault = createVault(201, origin)
    const failRes = await runBuiltCli(['http', 'run', 'smoke', '--vault', failVault, '--env', 'ci', '--json'])
    expect(failRes.code).toBe(1)
    expect(failRes.stderr).toBe('')
    const failJson = JSON.parse(failRes.stdout)
    expect(failJson.state).toBe('failed')

    const configRes = await runBuiltCli(['http', 'run', 'missing', '--vault', passVault, '--json'])
    expect(configRes.code).toBe(2)
    expect(configRes.stdout).toBe('')
    expect(configRes.stderr).toContain('[COLLECTION_NOT_FOUND]')
  })
})
