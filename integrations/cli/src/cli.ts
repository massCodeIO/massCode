import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { formatHelpText, parseCliArgs, readCliVersion } from './args'
import { CliConfigError } from './errors'
import { formatReportJson, formatReportText } from './format'
import { runPreparedHttpCollection } from './runner'
import { prepareCliHttpRun } from './vault'

export interface CliIo {
  stdout: (text: string) => void
  stderr: (text: string) => void
  env?: NodeJS.ProcessEnv
}

export async function runCli(
  argv: string[],
  io: CliIo = {
    stdout: text => process.stdout.write(`${text}\n`),
    stderr: text => process.stderr.write(`${text}\n`),
    env: process.env,
  },
): Promise<number> {
  try {
    const command = parseCliArgs(argv)
    if (command.kind === 'help') {
      io.stdout(formatHelpText())
      return 0
    }
    if (command.kind === 'version') {
      io.stdout(readCliVersion())
      return 0
    }

    const prepared = prepareCliHttpRun(command.options, io.env ?? process.env)
    const report = await runPreparedHttpCollection(prepared, {
      continueOnFailure: command.options.continueOnFailure,
      insecure: command.options.insecure,
      timeoutMs: command.options.timeoutMs,
    })

    io.stdout(
      command.options.json
        ? formatReportJson(report)
        : formatReportText(report),
    )

    return report.state === 'passed' ? 0 : 1
  }
  catch (error) {
    if (error instanceof CliConfigError) {
      io.stderr(`[${error.code}] ${error.message}`)
      return 2
    }
    const message = error instanceof Error ? error.message : String(error)
    io.stderr(`[INTERNAL_ERROR] ${message}`)
    return 2
  }
}

function checkEntrypoint(): boolean {
  const argPath = process.argv[1]
  if (!argPath) {
    return false
  }
  const modulePath = fileURLToPath(import.meta.url)
  try {
    return fs.realpathSync(argPath) === fs.realpathSync(modulePath)
  }
  catch {
    return path.resolve(argPath) === path.resolve(modulePath)
  }
}

if (checkEntrypoint()) {
  const exitCode = await runCli(process.argv.slice(2))
  process.exitCode = exitCode
}
