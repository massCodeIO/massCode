export const DEFAULT_MCP_URL = 'http://127.0.0.1:4321/mcp'
export const DEFAULT_TIMEOUT_MS = 60_000
export const MIN_TIMEOUT_MS = 1_000
export const MAX_TIMEOUT_MS = 600_000
export const MAX_MESSAGE_BYTES = 2 * 1024 * 1024

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost'])

export type BridgeConfigResult
  = | { mode: 'help' }
    | { mode: 'version' }
    | {
      mode: 'run'
      url: URL
      token: string
      timeoutMs: number
    }

/**
 * Validates that the target MCP endpoint points strictly to local loopback HTTP.
 */
export function normalizeLoopbackMcpUrl(rawUrl: string): URL {
  const trimmed = rawUrl.trim()
  if (!trimmed) {
    throw new Error('massCode MCP URL cannot be empty.')
  }

  let url: URL
  try {
    url = new URL(trimmed)
  }
  catch {
    throw new Error(`Invalid massCode MCP URL: "${rawUrl}". Expected http://127.0.0.1:<port>/mcp.`)
  }

  if (url.protocol !== 'http:') {
    throw new Error(`Unsupported MCP URL protocol "${url.protocol}". Only http:// loopback URLs are allowed.`)
  }

  if (url.username || url.password) {
    throw new Error('MCP URL must not contain credentials (userinfo). Pass the token via MASSCODE_INTEGRATION_TOKEN.')
  }

  if (url.search) {
    throw new Error('MCP URL must not contain query parameters.')
  }

  if (url.hash) {
    throw new Error('MCP URL must not contain a URL fragment (#hash).')
  }

  if (!LOOPBACK_HOSTS.has(url.hostname.toLowerCase())) {
    throw new Error(
      `Refusing non-loopback MCP host "${url.hostname}". massCode MCP bridge only connects to localhost (127.0.0.1 or localhost).`,
    )
  }

  if (url.pathname === '' || url.pathname === '/') {
    url.pathname = '/mcp'
  }
  else if (url.pathname !== '/mcp' && url.pathname !== '/mcp/') {
    throw new Error(`Unsupported MCP URL path "${url.pathname}". Expected /mcp.`)
  }

  return url
}

function parseTimeoutMs(rawTimeout: string): number {
  const trimmed = rawTimeout.trim()
  if (!/^\d+$/.test(trimmed)) {
    throw new Error(`Invalid timeout "${rawTimeout}". Expected an integer in milliseconds (${MIN_TIMEOUT_MS}..${MAX_TIMEOUT_MS}).`)
  }

  const parsed = Number(trimmed)
  if (!Number.isSafeInteger(parsed) || parsed < MIN_TIMEOUT_MS || parsed > MAX_TIMEOUT_MS) {
    throw new Error(`Timeout ${parsed}ms is out of range. Expected ${MIN_TIMEOUT_MS}..${MAX_TIMEOUT_MS}ms.`)
  }

  return parsed
}

function readFlagValue(
  argv: string[],
  index: number,
  flagName: string,
): { value: string, nextIndex: number } {
  const current = argv[index]
  const eqPrefix = `${flagName}=`
  if (current.startsWith(eqPrefix)) {
    const value = current.slice(eqPrefix.length)
    if (!value) {
      throw new Error(`Flag ${flagName} requires a value.`)
    }
    return { value, nextIndex: index }
  }

  const next = argv[index + 1]
  if (next === undefined || next.startsWith('-')) {
    throw new Error(`Flag ${flagName} requires a value.`)
  }

  return { value: next, nextIndex: index + 1 }
}

/**
 * Parses CLI flags and environment variables for the stdio-to-loopback bridge.
 */
export function parseBridgeConfig(
  argv: string[],
  env: NodeJS.ProcessEnv,
): BridgeConfigResult {
  let cliUrl: string | undefined
  let cliTimeout: string | undefined

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--help' || arg === '-h') {
      return { mode: 'help' }
    }
    if (arg === '--version' || arg === '-v') {
      return { mode: 'version' }
    }
    if (arg === '--url' || arg.startsWith('--url=')) {
      const { value, nextIndex } = readFlagValue(argv, i, '--url')
      cliUrl = value
      i = nextIndex
      continue
    }
    if (arg === '--timeout' || arg.startsWith('--timeout=')) {
      const { value, nextIndex } = readFlagValue(argv, i, '--timeout')
      cliTimeout = value
      i = nextIndex
      continue
    }
    throw new Error(`Unknown argument "${arg}". Run with --help for usage.`)
  }

  const rawUrl
    = cliUrl
      || env.MASSCODE_MCP_URL?.trim()
      || env.MASSCODE_API_URL?.trim()
      || DEFAULT_MCP_URL
  const url = normalizeLoopbackMcpUrl(rawUrl)

  const token
    = env.MASSCODE_INTEGRATION_TOKEN?.trim()
      || env.MASSCODE_API_TOKEN?.trim()
      || ''
  if (!token) {
    throw new Error(
      'Missing integration token. Enable API integrations in massCode (Preferences -> API), generate a token, and set MASSCODE_INTEGRATION_TOKEN.',
    )
  }

  const rawTimeout = cliTimeout ?? env.MASSCODE_MCP_TIMEOUT_MS?.trim()
  const timeoutMs
    = rawTimeout !== undefined && rawTimeout !== ''
      ? parseTimeoutMs(rawTimeout)
      : DEFAULT_TIMEOUT_MS

  return {
    mode: 'run',
    url,
    token,
    timeoutMs,
  }
}
