import type { CliHttpRunReport } from './types'

export function formatReportJson(report: CliHttpRunReport): string {
  return JSON.stringify(report, null, 2)
}

export function formatReportText(report: CliHttpRunReport): string {
  const lines: string[] = []
  const envLabel = report.environment ?? 'none'
  lines.push(`Collection: ${report.collection} (env: ${envLabel})`)

  for (const step of report.steps) {
    const tag = step.state === 'passed'
      ? 'PASS'
      : step.state === 'failed'
        ? 'FAIL'
        : 'SKIP'

    if (step.state === 'skipped') {
      lines.push(`[${tag}] ${step.method} ${step.name}`)
      continue
    }

    const statusLabel = step.status === null ? 'ERR' : String(step.status)
    const durationLabel = step.durationMs === null ? '-' : `${step.durationMs}ms`
    lines.push(`[${tag}] ${step.method} ${step.name} (${statusLabel}, ${durationLabel})`)

    if (step.error) {
      lines.push(`  error: ${step.error}`)
    }
    if (step.graphql && step.graphql !== 'success') {
      lines.push(`  graphql: ${step.graphql}`)
    }
    for (const assertion of step.assertions) {
      if (!assertion.ok) {
        lines.push(`  assertion failed: ${assertion.name || `#${assertion.index + 1}`} (${assertion.errorCode ?? 'failed'})`)
      }
    }
    for (const extraction of step.extractions) {
      if (!extraction.ok) {
        lines.push(`  extraction failed: ${extraction.name} (${extraction.errorCode ?? 'failed'})`)
      }
    }
  }

  lines.push(
    `Result: ${report.state.toUpperCase()} — ${report.summary.passed}/${report.summary.total} passed, ${report.summary.failed} failed, ${report.summary.skipped} skipped (${report.durationMs}ms)`,
  )

  return lines.join('\n')
}
