import path from 'node:path'
import {
  CODE_SPACE_ID,
  DRAWINGS_SPACE_ID,
  HTTP_SPACE_ID,
  INBOX_DIR_NAME,
  MATH_SPACE_ID,
  META_DIR_NAME,
  NOTES_SPACE_ID,
  SPACE_IDS,
  TRASH_DIR_NAME,
} from './runtime/constants'
import { toPosixPath } from './runtime/shared/path'

export const NOTES_SPACE_WATCH_PREFIX = NOTES_SPACE_ID.toLowerCase()
export const CODE_SPACE_WATCH_PREFIX = CODE_SPACE_ID.toLowerCase()
const MANAGED_NOTES_ASSETS_WATCH_ROOT
  = `${NOTES_SPACE_WATCH_PREFIX}/${META_DIR_NAME}/assets`.toLowerCase()

export function normalizeRelativeWatchPath(
  watchRootPath: string,
  changedPath: string,
): string | null {
  const normalizedChangedPath = changedPath.trim()
  if (!normalizedChangedPath) {
    return null
  }

  const absolutePath = path.isAbsolute(normalizedChangedPath)
    ? normalizedChangedPath
    : path.join(watchRootPath, normalizedChangedPath)
  const relativePath = toPosixPath(path.relative(watchRootPath, absolutePath))

  if (!relativePath || relativePath === '.' || relativePath.startsWith('../')) {
    return null
  }

  return relativePath
}

export function getWatchPathSpaceId(
  relativePath: string | null,
): string | null {
  if (!relativePath) {
    return null
  }

  const [firstSegment] = relativePath.toLowerCase().split('/')
  return firstSegment && SPACE_IDS.has(firstSegment) ? firstSegment : null
}

function isTransientOrOsNoiseName(segment: string): boolean {
  const lower = segment.toLowerCase()
  return (
    lower === '.ds_store'
    || lower === 'thumbs.db'
    || lower === 'desktop.ini'
    || lower.startsWith('._')
    || lower.endsWith('.tmp')
    || lower.endsWith('.icloud')
    || (lower.startsWith('.') && lower.endsWith('.nosync'))
  )
}

export function shouldIgnoreWatchPath(
  watchRootPath: string,
  watchPath: string,
): boolean {
  const relativePath = normalizeRelativeWatchPath(watchRootPath, watchPath)
  if (!relativePath) {
    return false
  }

  if (relativePath.split('/').some(isTransientOrOsNoiseName)) {
    return true
  }

  const basename = path.posix.basename(relativePath)

  if (basename === '.meta.yaml' || basename === '.masscode-folder.yml') {
    return false
  }

  if (getWatchPathSpaceId(relativePath)) {
    return false
  }

  const normalizedRelativePath = relativePath.toLowerCase()
  const metaPrefix = META_DIR_NAME.toLowerCase()
  if (normalizedRelativePath === metaPrefix) {
    return false
  }

  const inboxPrefix = `${META_DIR_NAME}/${INBOX_DIR_NAME}`.toLowerCase()
  const trashPrefix = `${META_DIR_NAME}/${TRASH_DIR_NAME}`.toLowerCase()
  const canContainSnippets
    = normalizedRelativePath === inboxPrefix
      || normalizedRelativePath.startsWith(`${inboxPrefix}/`)
      || normalizedRelativePath === trashPrefix
      || normalizedRelativePath.startsWith(`${trashPrefix}/`)

  if (canContainSnippets) {
    return false
  }

  return normalizedRelativePath
    .split('/')
    .some(segment => segment.startsWith('.'))
}

export function isNotesWatchPath(relativePath: string | null): boolean {
  return getWatchPathSpaceId(relativePath) === NOTES_SPACE_ID
}

export function isManagedNotesAssetsPath(relativePath: string | null): boolean {
  if (!relativePath) {
    return false
  }

  const normalizedRelativePath = relativePath.toLowerCase()
  return (
    normalizedRelativePath === MANAGED_NOTES_ASSETS_WATCH_ROOT
    || normalizedRelativePath.startsWith(`${MANAGED_NOTES_ASSETS_WATCH_ROOT}/`)
  )
}

export function getManagedNotesAssetName(
  relativePath: string | null,
): string | null {
  if (!isManagedNotesAssetsPath(relativePath) || !relativePath) {
    return null
  }

  const fileName = relativePath.slice(
    MANAGED_NOTES_ASSETS_WATCH_ROOT.length + 1,
  )
  return fileName && !fileName.includes('/') ? fileName : null
}

export function isCodeWatchPath(relativePath: string | null): boolean {
  return getWatchPathSpaceId(relativePath) === CODE_SPACE_ID
}

export function isMathWatchPath(relativePath: string | null): boolean {
  return getWatchPathSpaceId(relativePath) === MATH_SPACE_ID
}

export function isHttpWatchPath(relativePath: string | null): boolean {
  return getWatchPathSpaceId(relativePath) === HTTP_SPACE_ID
}

export function isDrawingsWatchPath(relativePath: string | null): boolean {
  return getWatchPathSpaceId(relativePath) === DRAWINGS_SPACE_ID
}

export function toCodeRelativePath(relativePath: string): string | null {
  const normalizedRelativePath = relativePath.toLowerCase()

  if (normalizedRelativePath === CODE_SPACE_WATCH_PREFIX) {
    return null
  }

  const codePrefix = `${CODE_SPACE_WATCH_PREFIX}/`
  if (!normalizedRelativePath.startsWith(codePrefix)) {
    return null
  }

  return relativePath.slice(codePrefix.length)
}

export function toNotesRelativePath(relativePath: string): string | null {
  const normalizedRelativePath = relativePath.toLowerCase()

  if (normalizedRelativePath === NOTES_SPACE_WATCH_PREFIX) {
    return null
  }

  const notesPrefix = `${NOTES_SPACE_WATCH_PREFIX}/`
  if (!normalizedRelativePath.startsWith(notesPrefix)) {
    return null
  }

  return relativePath.slice(notesPrefix.length)
}

export function isCodeSyncRelevantPath(relativePath: string): boolean {
  const sub = toCodeRelativePath(relativePath)
  if (!sub) {
    return false
  }

  const lower = sub.toLowerCase()
  const base = path.posix.basename(lower)
  return (
    lower.endsWith('.md')
    || lower === '.masscode/state.json'
    || base === '.meta.yaml'
    || base === '.masscode-folder.yml'
    || base === '.icon.png'
  )
}

export function isNotesSyncRelevantPath(relativePath: string): boolean {
  const sub = toNotesRelativePath(relativePath)
  if (!sub) {
    return false
  }

  const lower = sub.toLowerCase()
  const base = path.posix.basename(lower)
  return (
    lower.endsWith('.md')
    || lower === '.masscode/state.json'
    || base === '.meta.yaml'
    || base === '.icon.png'
    || lower.startsWith('assets/')
  )
}

export function isHttpSyncRelevantPath(relativePath: string): boolean {
  if (!isHttpWatchPath(relativePath)) {
    return false
  }

  const lower = relativePath.toLowerCase()
  const httpPrefix = `${HTTP_SPACE_ID}/`
  if (!lower.startsWith(httpPrefix)) {
    return false
  }

  const sub = lower.slice(httpPrefix.length)
  const base = path.posix.basename(sub)
  return (
    sub.endsWith('.md')
    || sub === '.state.yaml'
    || base === '.icon.png'
    || sub.startsWith('.history/')
  )
}

export function isMathSyncRelevantPath(relativePath: string): boolean {
  return relativePath.toLowerCase() === `${MATH_SPACE_ID}/.state.yaml`
}

export function isDrawingsSyncRelevantPath(relativePath: string): boolean {
  if (!isDrawingsWatchPath(relativePath)) {
    return false
  }

  const lower = relativePath.toLowerCase()
  const base = path.posix.basename(lower)
  return base.endsWith('.excalidraw') && !base.startsWith('.')
}

export function isSpaceSyncRelevantPath(relativePath: string): boolean {
  switch (getWatchPathSpaceId(relativePath)) {
    case CODE_SPACE_ID:
      return isCodeSyncRelevantPath(relativePath)
    case NOTES_SPACE_ID:
      return isNotesSyncRelevantPath(relativePath)
    case HTTP_SPACE_ID:
      return isHttpSyncRelevantPath(relativePath)
    case MATH_SPACE_ID:
      return isMathSyncRelevantPath(relativePath)
    case DRAWINGS_SPACE_ID:
      return isDrawingsSyncRelevantPath(relativePath)
    default:
      return false
  }
}
