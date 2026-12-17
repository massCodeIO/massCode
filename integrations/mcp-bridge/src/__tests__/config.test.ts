import { describe, expect, it } from 'vitest'
import {
  DEFAULT_MCP_URL,
  DEFAULT_TIMEOUT_MS,
  normalizeLoopbackMcpUrl,
  parseBridgeConfig,
} from '../config.js'

describe('normalizeLoopbackMcpUrl', () => {
  it('accepts localhost and 127.0.0.1 loopback URLs targeting /mcp', () => {
    expect(normalizeLoopbackMcpUrl('http://127.0.0.1:4321').toString()).toBe('http://127.0.0.1:4321/mcp')
    expect(normalizeLoopbackMcpUrl('http://localhost:4567/mcp').toString()).toBe('http://localhost:4567/mcp')
    expect(normalizeLoopbackMcpUrl('http://127.0.0.1:4321/mcp/').toString()).toBe('http://127.0.0.1:4321/mcp/')
  })

  it('rejects non-loopback hosts, IPv6 ::1, non-http protocols, credentials, queries, fragments, and non-mcp paths', () => {
    expect(() => normalizeLoopbackMcpUrl('https://example.com/mcp')).toThrow(/protocol/i)
    expect(() => normalizeLoopbackMcpUrl('http://192.168.1.5:4321/mcp')).toThrow(/non-loopback/i)
    expect(() => normalizeLoopbackMcpUrl('http://evil.localhost.test:4321/mcp')).toThrow(/non-loopback/i)
    expect(() => normalizeLoopbackMcpUrl('http://[::1]:4321/mcp')).toThrow(/non-loopback/i)
    expect(() => normalizeLoopbackMcpUrl('http://user:pass@127.0.0.1:4321/mcp')).toThrow(/credentials/i)
    expect(() => normalizeLoopbackMcpUrl('http://127.0.0.1:4321/mcp?a=1')).toThrow(/query/i)
    expect(() => normalizeLoopbackMcpUrl('http://127.0.0.1:4321/mcp#frag')).toThrow(/fragment/i)
    expect(() => normalizeLoopbackMcpUrl('http://127.0.0.1:4321/captures')).toThrow(/path/i)
  })
})

describe('parseBridgeConfig', () => {
  it('returns help or version modes for informational flags', () => {
    expect(parseBridgeConfig(['--help'], {})).toEqual({ mode: 'help' })
    expect(parseBridgeConfig(['-h'], {})).toEqual({ mode: 'help' })
    expect(parseBridgeConfig(['--version'], {})).toEqual({ mode: 'version' })
    expect(parseBridgeConfig(['-v'], {})).toEqual({ mode: 'version' })
  })

  it('falls back to DEFAULT_MCP_URL when URL env vars are empty strings', () => {
    const config = parseBridgeConfig([], {
      MASSCODE_INTEGRATION_TOKEN: 'secret-token',
      MASSCODE_MCP_URL: '   ',
      MASSCODE_API_URL: '',
    })
    expect(config.mode).toBe('run')
    if (config.mode === 'run') {
      expect(config.url.toString()).toBe(DEFAULT_MCP_URL)
    }
  })

  it('uses defaults and respects precedence for URL, token, and timeout', () => {
    const defaults = parseBridgeConfig([], { MASSCODE_INTEGRATION_TOKEN: 'secret-token' })
    expect(defaults).toMatchObject({
      mode: 'run',
      token: 'secret-token',
      timeoutMs: DEFAULT_TIMEOUT_MS,
    })
    if (defaults.mode === 'run') {
      expect(defaults.url.toString()).toBe(DEFAULT_MCP_URL)
    }

    const fromFallbackEnv = parseBridgeConfig([], {
      MASSCODE_API_TOKEN: 'fallback-token',
      MASSCODE_API_URL: 'http://localhost:5000',
    })
    if (fromFallbackEnv.mode !== 'run') {
      throw new Error('Expected run mode')
    }
    expect(fromFallbackEnv.token).toBe('fallback-token')
    expect(fromFallbackEnv.url.toString()).toBe('http://localhost:5000/mcp')

    const fromPrimaryAndCli = parseBridgeConfig(
      ['--url', 'http://127.0.0.1:4999/mcp', '--timeout=15000'],
      {
        MASSCODE_INTEGRATION_TOKEN: 'primary-token',
        MASSCODE_API_TOKEN: 'fallback-token',
        MASSCODE_MCP_URL: 'http://127.0.0.1:4888/mcp',
        MASSCODE_API_URL: 'http://127.0.0.1:4777',
        MASSCODE_MCP_TIMEOUT_MS: '30000',
      },
    )
    if (fromPrimaryAndCli.mode !== 'run') {
      throw new Error('Expected run mode')
    }
    expect(fromPrimaryAndCli.token).toBe('primary-token')
    expect(fromPrimaryAndCli.url.toString()).toBe('http://127.0.0.1:4999/mcp')
    expect(fromPrimaryAndCli.timeoutMs).toBe(15_000)
  })

  it('fails clearly on missing token, invalid timeout, or unknown flags', () => {
    expect(() => parseBridgeConfig([], {})).toThrow(/MASSCODE_INTEGRATION_TOKEN/)
    expect(() => parseBridgeConfig(['--unknown'], { MASSCODE_INTEGRATION_TOKEN: 't' })).toThrow(/Unknown argument/)
    expect(() => parseBridgeConfig(['--url'], { MASSCODE_INTEGRATION_TOKEN: 't' })).toThrow(/requires a value/)
    expect(() => parseBridgeConfig(['--timeout', '500'], { MASSCODE_INTEGRATION_TOKEN: 't' })).toThrow(/out of range/)
    expect(() => parseBridgeConfig(['--timeout', 'abc'], { MASSCODE_INTEGRATION_TOKEN: 't' })).toThrow(/Invalid timeout/)
  })
})
