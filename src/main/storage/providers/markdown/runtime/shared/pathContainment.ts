import path from 'node:path'

export function isSafeRelativeVaultPath(filePath: unknown): filePath is string {
  if (typeof filePath !== 'string' || !filePath || filePath.includes('\0')) {
    return false
  }

  if (
    filePath.startsWith('/')
    || filePath.startsWith('\\')
    || path.isAbsolute(filePath)
    || path.win32.isAbsolute(filePath)
  ) {
    return false
  }

  const normalized = filePath.replaceAll('\\', '/')
  const segments = normalized.split('/')
  if (segments.includes('..')) {
    return false
  }

  return true
}

export function resolveVaultFilePath(
  rootPath: string,
  filePath: unknown,
): string | null {
  if (!isSafeRelativeVaultPath(filePath)) {
    return null
  }

  const normalizedRoot = path.resolve(rootPath)
  const resolved = path.resolve(normalizedRoot, filePath)
  if (
    resolved === normalizedRoot
    || !resolved.startsWith(`${normalizedRoot}${path.sep}`)
  ) {
    return null
  }

  return resolved
}
