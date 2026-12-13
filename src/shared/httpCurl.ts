/** Check whether input text starts with a cURL command (ignoring leading comments and `$ ` prompt). */
export function looksLikeCurlCommand(input: string): boolean {
  const lines = input.replace(/\r\n?/g, '\n').split('\n')

  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#'))
      continue

    const normalized = trimmed.replace(/^\$\s+/, '')
    return /^curl(?:\.exe)?\s+\S/i.test(normalized)
  }

  return false
}
