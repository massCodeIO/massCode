import type { CliHttpRunOptions, CliSecretMapping } from './types'
import { readFileSync } from 'node:fs'
import { CliConfigError } from './errors'

const VARIABLE_NAME_RE = /^(?!__proto__$|constructor$|prototype$)[\w.-]{1,128}$/u
const MAX_TIMEOUT_MS = 300_000

export type ParsedCliCommand
  = | { kind: 'help' }
    | { kind: 'version' }
    | { kind: 'http-run', options: CliHttpRunOptions }

export function readCliVersion(): string {
  try {
    const raw = readFileSync(new URL('../package.json', import.meta.url), 'utf8')
    const parsed = JSON.parse(raw) as { version?: unknown }
    if (typeof parsed.version === 'string' && parsed.version.trim()) {
      return parsed.version.trim()
    }
  }
  catch {
    // Fall back to default version if package metadata cannot be read.
  }
  return '0.1.0'
}

export function formatHelpText(): string {
  return [
    'Usage:',
    '  masscode http run <collection> --vault <path> [options]',
    '',
    'Options:',
    '  --vault <path>           Path to the massCode Markdown Vault directory (required)',
    '  --env <name>             Saved HTTP environment name from .state.yaml',
    '  --secret NAME=ENV_VAR    Bind a secret variable from a process environment variable (repeatable)',
    '  --continue-on-failure    Continue running remaining requests after a failed step',
    '  --insecure               Skip TLS certificate verification',
    '  --timeout <ms>           Per-request timeout in milliseconds (1..300000, default: 30000)',
    '  --json                   Output a single JSON report to stdout',
    '  -h, --help               Show this help message',
    '  -v, --version            Show CLI version',
  ].join('\n')
}

function takeValue(
  argv: string[],
  index: number,
  flag: string,
  inlineValue?: string,
): { value: string, nextIndex: number } {
  if (inlineValue !== undefined) {
    if (!inlineValue) {
      throw new CliConfigError('INVALID_ARGS', `Option ${flag} requires a value`)
    }
    return { value: inlineValue, nextIndex: index }
  }

  const next = argv[index + 1]
  if (next === undefined || next.startsWith('-')) {
    throw new CliConfigError('INVALID_ARGS', `Option ${flag} requires a value`)
  }
  return { value: next, nextIndex: index + 1 }
}

function parseSecretMapping(raw: string): CliSecretMapping {
  const separator = raw.indexOf('=')
  if (separator <= 0) {
    throw new CliConfigError(
      'INVALID_SECRET_MAPPING',
      'Secret mapping must use NAME=ENV_VAR format',
    )
  }

  const name = raw.slice(0, separator)
  const envVar = raw.slice(separator + 1)

  if (!VARIABLE_NAME_RE.test(name)) {
    throw new CliConfigError(
      'INVALID_SECRET_MAPPING',
      `Invalid secret variable name: "${name}"`,
    )
  }

  if (!envVar || /\s/.test(envVar)) {
    throw new CliConfigError(
      'INVALID_SECRET_MAPPING',
      `Invalid environment variable name for secret "${name}"`,
    )
  }

  return { name, envVar }
}

function parseTimeout(raw: string): number {
  if (!/^\d+$/.test(raw)) {
    throw new CliConfigError(
      'INVALID_TIMEOUT',
      `Invalid --timeout value "${raw}". Expected an integer between 1 and ${MAX_TIMEOUT_MS}`,
    )
  }

  const parsed = Number(raw)
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > MAX_TIMEOUT_MS) {
    throw new CliConfigError(
      'INVALID_TIMEOUT',
      `Invalid --timeout value "${raw}". Expected an integer between 1 and ${MAX_TIMEOUT_MS}`,
    )
  }

  return parsed
}

export function parseCliArgs(argv: string[]): ParsedCliCommand {
  if (argv.length === 0) {
    return { kind: 'help' }
  }

  if (argv.includes('--help') || argv.includes('-h')) {
    return { kind: 'help' }
  }

  if (argv.includes('--version') || argv.includes('-v')) {
    if (argv.length === 1) {
      return { kind: 'version' }
    }
    throw new CliConfigError(
      'INVALID_ARGS',
      'Cannot combine --version with other arguments',
    )
  }

  if (argv[0] !== 'http' || argv[1] !== 'run') {
    throw new CliConfigError(
      'INVALID_COMMAND',
      'Unsupported command. Expected: masscode http run <collection> --vault <path>',
    )
  }

  let collection: string | undefined
  let vaultPath: string | undefined
  let envName: string | undefined
  const secrets = new Map<string, CliSecretMapping>()
  let continueOnFailure = false
  let insecure = false
  let timeoutMs: number | undefined
  let json = false

  for (let i = 2; i < argv.length; i++) {
    const token = argv[i]
    if (!token.startsWith('-')) {
      if (collection !== undefined) {
        throw new CliConfigError(
          'INVALID_ARGS',
          `Unexpected positional argument: "${token}"`,
        )
      }
      collection = token
      continue
    }

    const eqIndex = token.indexOf('=')
    const flag = eqIndex >= 0 ? token.slice(0, eqIndex) : token
    const inlineValue = eqIndex >= 0 ? token.slice(eqIndex + 1) : undefined

    switch (flag) {
      case '--vault': {
        const res = takeValue(argv, i, flag, inlineValue)
        vaultPath = res.value
        i = res.nextIndex
        break
      }
      case '--env': {
        const res = takeValue(argv, i, flag, inlineValue)
        envName = res.value
        i = res.nextIndex
        break
      }
      case '--secret': {
        const res = takeValue(argv, i, flag, inlineValue)
        const mapping = parseSecretMapping(res.value)
        secrets.set(mapping.name, mapping)
        i = res.nextIndex
        break
      }
      case '--timeout': {
        const res = takeValue(argv, i, flag, inlineValue)
        timeoutMs = parseTimeout(res.value)
        i = res.nextIndex
        break
      }
      case '--continue-on-failure': {
        if (inlineValue !== undefined) {
          throw new CliConfigError(
            'INVALID_ARGS',
            `${flag} does not accept a value`,
          )
        }
        continueOnFailure = true
        break
      }
      case '--insecure': {
        if (inlineValue !== undefined) {
          throw new CliConfigError(
            'INVALID_ARGS',
            `${flag} does not accept a value`,
          )
        }
        insecure = true
        break
      }
      case '--json': {
        if (inlineValue !== undefined) {
          throw new CliConfigError(
            'INVALID_ARGS',
            `${flag} does not accept a value`,
          )
        }
        json = true
        break
      }
      default:
        throw new CliConfigError('INVALID_ARGS', `Unknown option: ${flag}`)
    }
  }

  if (!collection || !collection.trim()) {
    throw new CliConfigError(
      'INVALID_ARGS',
      'Missing required <collection> argument',
    )
  }

  if (!vaultPath || !vaultPath.trim()) {
    throw new CliConfigError('INVALID_ARGS', 'Missing required --vault <path>')
  }

  return {
    kind: 'http-run',
    options: {
      collection,
      vaultPath,
      ...(envName !== undefined ? { envName } : {}),
      secrets: [...secrets.values()],
      continueOnFailure,
      insecure,
      ...(timeoutMs !== undefined ? { timeoutMs } : {}),
      json,
    },
  }
}
