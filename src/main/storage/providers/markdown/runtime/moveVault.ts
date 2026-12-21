import path from 'node:path'
import fs from 'fs-extra'
import { getFileAvailability } from './shared/cloudFiles'

export interface DirectoryState {
  exists: boolean
  isEmpty: boolean
}

function normalizeAbsolutePath(targetPath: string): string {
  return path.resolve(targetPath)
}

function isNestedPath(parentPath: string, childPath: string): boolean {
  const relativePath = path.relative(parentPath, childPath)

  return (
    relativePath !== ''
    && relativePath !== '.'
    && !relativePath.startsWith('..')
    && !path.isAbsolute(relativePath)
  )
}

export function assertMovePathsValid(
  sourcePath: string,
  targetPath: string,
): {
    sourcePath: string
    targetPath: string
  } {
  if (!targetPath.trim()) {
    throw new Error('Target vault path is required.')
  }

  const normalizedSourcePath = normalizeAbsolutePath(sourcePath)
  const normalizedTargetPath = normalizeAbsolutePath(targetPath)

  if (normalizedSourcePath === normalizedTargetPath) {
    throw new Error('Cannot move the vault to the current directory.')
  }

  if (isNestedPath(normalizedSourcePath, normalizedTargetPath)) {
    throw new Error('Cannot move the vault into a nested directory.')
  }

  if (isNestedPath(normalizedTargetPath, normalizedSourcePath)) {
    throw new Error(
      'Cannot move the vault into a parent directory of the current vault.',
    )
  }

  if (!fs.pathExistsSync(normalizedSourcePath)) {
    throw new Error('Current vault path does not exist.')
  }

  return {
    sourcePath: normalizedSourcePath,
    targetPath: normalizedTargetPath,
  }
}

export function getDirectoryState(targetPath: string): DirectoryState {
  if (!fs.pathExistsSync(targetPath)) {
    return {
      exists: false,
      isEmpty: true,
    }
  }

  return {
    exists: true,
    isEmpty: fs.readdirSync(targetPath).length === 0,
  }
}

export function findVaultCloudPlaceholders(rootPath: string): string[] {
  const placeholders: string[] = []
  const queue = [normalizeAbsolutePath(rootPath)]

  while (queue.length > 0) {
    const currentPath = queue.pop()!
    let entries
    try {
      entries = fs.readdirSync(currentPath, { withFileTypes: true })
    }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        continue
      }
      throw error
    }

    for (const entry of entries) {
      const entryPath = path.join(currentPath, entry.name)
      if (entry.isDirectory()) {
        queue.push(entryPath)
      }
      else if (entry.isFile() && getFileAvailability(entryPath).isCloudPlaceholder) {
        placeholders.push(entryPath)
      }
    }
  }

  return placeholders
}

export function moveVault(sourcePath: string, targetPath: string): void {
  const paths = assertMovePathsValid(sourcePath, targetPath)
  const placeholders = findVaultCloudPlaceholders(paths.sourcePath)
  if (placeholders.length > 0) {
    throw new Error(
      `CLOUD_FILE_NOT_DOWNLOADED:Cannot move the vault while ${placeholders.length} cloud file(s) are not downloaded locally. Wait for downloads to finish and try again.`,
    )
  }

  fs.ensureDirSync(paths.targetPath)

  fs.readdirSync(paths.sourcePath).forEach((entry) => {
    fs.moveSync(
      path.join(paths.sourcePath, entry),
      path.join(paths.targetPath, entry),
      { overwrite: true },
    )
  })

  if (
    fs.pathExistsSync(paths.sourcePath)
    && fs.readdirSync(paths.sourcePath).length === 0
  ) {
    fs.removeSync(paths.sourcePath)
  }
}
