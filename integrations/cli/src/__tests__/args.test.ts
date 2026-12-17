import { describe, expect, it } from 'vitest'
import { formatHelpText, parseCliArgs, readCliVersion } from '../args'
import { CliConfigError } from '../errors'

describe('parseCliArgs', () => {
  it('returns help for empty argv or -h/--help', () => {
    expect(parseCliArgs([])).toEqual({ kind: 'help' })
    expect(parseCliArgs(['-h'])).toEqual({ kind: 'help' })
    expect(parseCliArgs(['http', 'run', '--help'])).toEqual({ kind: 'help' })
    expect(formatHelpText()).toContain('masscode http run <collection> --vault <path>')
  })

  it('returns version for -v/--version', () => {
    expect(parseCliArgs(['-v'])).toEqual({ kind: 'version' })
    expect(parseCliArgs(['--version'])).toEqual({ kind: 'version' })
    expect(readCliVersion()).toMatch(/^\d+\.\d+\.\d+/)
  })

  it('parses full http run command with flags and repeatable secrets', () => {
    const parsed = parseCliArgs([
      'http',
      'run',
      'http/auth',
      '--vault',
      './vault',
      '--env=staging',
      '--secret',
      'apiKey=CI_API_KEY',
      '--secret=dbPass=CI_DB_PASS',
      '--continue-on-failure',
      '--insecure',
      '--timeout',
      '5000',
      '--json',
    ])

    expect(parsed).toEqual({
      kind: 'http-run',
      options: {
        collection: 'http/auth',
        vaultPath: './vault',
        envName: 'staging',
        secrets: [
          { name: 'apiKey', envVar: 'CI_API_KEY' },
          { name: 'dbPass', envVar: 'CI_DB_PASS' },
        ],
        continueOnFailure: true,
        insecure: true,
        timeoutMs: 5000,
        json: true,
      },
    })
  })

  it('throws CliConfigError for invalid commands, missing flags, or invalid values', () => {
    expect(() => parseCliArgs(['--version', '--json'])).toThrowError(CliConfigError)
    expect(() => parseCliArgs(['search', 'jwt'])).toThrowError(CliConfigError)
    expect(() => parseCliArgs(['http', 'run'])).toThrowError(CliConfigError)
    expect(() => parseCliArgs(['http', 'run', 'auth'])).toThrowError(CliConfigError)
    expect(() => parseCliArgs(['http', 'run', 'auth', '--vault', './v', '--unknown'])).toThrowError(CliConfigError)
    expect(() => parseCliArgs(['http', 'run', 'auth', '--vault', './v', '--secret', 'bad'])).toThrowError(CliConfigError)
    expect(() => parseCliArgs(['http', 'run', 'auth', '--vault', './v', '--secret', '__proto__=ENV'])).toThrowError(CliConfigError)
    expect(() => parseCliArgs(['http', 'run', 'auth', '--vault', './v', '--timeout', '0'])).toThrowError(CliConfigError)
    expect(() => parseCliArgs(['http', 'run', 'auth', '--vault', './v', '--timeout', '300001'])).toThrowError(CliConfigError)
    expect(() => parseCliArgs(['http', 'run', 'auth', '--vault', './v', '--json=true'])).toThrowError(CliConfigError)
  })
})
