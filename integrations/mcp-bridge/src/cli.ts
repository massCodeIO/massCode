#!/usr/bin/env node
import type { McpBridge } from './bridge.js'
import { readFileSync } from 'node:fs'
import process from 'node:process'
import { createMcpBridge } from './bridge.js'
import { DEFAULT_MCP_URL, DEFAULT_TIMEOUT_MS, parseBridgeConfig } from './config.js'

function readPackageVersion(): string {
  try {
    const raw = readFileSync(new URL('../package.json', import.meta.url), 'utf8')
    const parsed = JSON.parse(raw) as { version?: unknown }
    return typeof parsed.version === 'string' ? parsed.version : '0.0.0'
  }
  catch {
    return '0.0.0'
  }
}

function printHelp(): void {
  process.stdout.write(`masscode-mcp v${readPackageVersion()}

Local stdio-to-loopback MCP bridge for the massCode desktop app.

Usage:
  masscode-mcp [--url <loopback-url>] [--timeout <ms>]

Options:
  --url <url>       Loopback MCP endpoint (default: ${DEFAULT_MCP_URL})
  --timeout <ms>    Per-request timeout in milliseconds (default: ${DEFAULT_TIMEOUT_MS})
  -v, --version     Print version and exit
  -h, --help        Show this help message and exit

Environment variables:
  MASSCODE_INTEGRATION_TOKEN   Required Integration API token from Preferences -> API
  MASSCODE_API_TOKEN           Fallback token env var
  MASSCODE_MCP_URL             Optional loopback MCP endpoint URL
  MASSCODE_API_URL             Fallback loopback base URL (normalized to /mcp)
  MASSCODE_MCP_TIMEOUT_MS      Optional request timeout in milliseconds
`)
}

async function main(): Promise<void> {
  let config
  try {
    config = parseBridgeConfig(process.argv.slice(2), process.env)
  }
  catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    process.stderr.write(`[masscode-mcp] ${message}\n`)
    process.exitCode = 1
    return
  }

  if (config.mode === 'help') {
    printHelp()
    return
  }

  if (config.mode === 'version') {
    process.stdout.write(`${readPackageVersion()}\n`)
    return
  }

  let bridge: McpBridge | null = null

  const onStdoutError = (error: NodeJS.ErrnoException) => {
    if (error.code === 'EPIPE') {
      bridge?.close()
      return
    }
    if (!process.stderr.destroyed && !process.stderr.writableEnded) {
      process.stderr.write(`[masscode-mcp] stdout error: ${error.message}\n`)
    }
    process.exitCode = 1
    bridge?.close()
  }

  const onStderrError = (error: NodeJS.ErrnoException) => {
    if (error.code === 'EPIPE') {
      bridge?.close()
      return
    }
    process.exitCode = 1
    bridge?.close()
  }

  const onSignal = () => {
    bridge?.close()
  }

  process.stdout.on('error', onStdoutError)
  process.stderr.on('error', onStderrError)
  process.once('SIGINT', onSignal)
  process.once('SIGTERM', onSignal)

  bridge = createMcpBridge({
    url: config.url,
    token: config.token,
    timeoutMs: config.timeoutMs,
    input: process.stdin,
    output: process.stdout,
    errorOutput: process.stderr,
  })

  try {
    await bridge.run()
  }
  finally {
    process.off('SIGINT', onSignal)
    process.off('SIGTERM', onSignal)
    process.stdout.off('error', onStdoutError)
    process.stderr.off('error', onStderrError)
  }
}

void main()
