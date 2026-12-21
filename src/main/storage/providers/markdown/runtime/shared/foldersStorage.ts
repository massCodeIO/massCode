import path from 'node:path'
import fs from 'fs-extra'
import { enqueueCloudDownload } from '../../cloudDownloads'
import { LEGACY_FOLDER_META_FILE_NAME, META_FILE_NAME } from '../constants'
import { assertVaultNotHydrating, throwStorageError } from '../validation'
import { rememberAppFileChange } from './appChanges'
import { getFileAvailability } from './cloudFiles'
import { throwCloudContentUnavailable } from './cloudGuards'
import {
  buildFolderTree,
  collectDescendantIds,
  findFolderByIdPure,
  type FolderLike,
  reorderFolderSiblings,
  sortFoldersForTree,
  type WithChildren,
} from './folderIndex'
import { depthOfRelativePath, toPosixPath } from './path'

export function getFoldersSortedByCreatedAt<
  T extends {
    createdAt: number
  },
>(folders: T[]): T[] {
  return [...folders].sort((a, b) => b.createdAt - a.createdAt)
}

export function getFoldersTreeSorted<T extends FolderLike>(
  folders: T[],
): WithChildren<T>[] {
  return buildFolderTree(sortFoldersForTree([...folders]))
}

export function resolveFolderRelativePath(
  folderPathMap: ReadonlyMap<number, string>,
  parentId: number | null,
  name: string,
): string {
  const parentPath
    = parentId !== null ? folderPathMap.get(parentId) : undefined
  return parentPath ? path.posix.join(parentPath, name) : name
}

export interface CreateFolderStateBase<TFolder = unknown> {
  counters: {
    folderId: number
  }
  folders: TFolder[]
  provisional?: boolean
}

export interface CreateFolderContext {
  id: number
  name: string
  now: number
  orderIndex: number
  parentId: number | null
}

export function createFolderInStateAndDisk<
  TState extends CreateFolderStateBase,
>(input: {
  state: TState
  rootPath: string
  parentId: number | null
  name: string
  buildFolderPathMap: (state: TState) => Map<number, string>
  getNextFolderOrder: (state: TState, parentId: number | null) => number
  createFolder: (context: CreateFolderContext) => TState['folders'][number]
}): {
    folder: TState['folders'][number]
    folderRelativePath: string
    id: number
  } {
  assertVaultNotHydrating(input.state)

  const folderPathMap = input.buildFolderPathMap(input.state)
  const folderRelativePath = resolveFolderRelativePath(
    folderPathMap,
    input.parentId,
    input.name,
  )
  const folderAbsPath = path.join(input.rootPath, folderRelativePath)
  fs.ensureDirSync(folderAbsPath)
  rememberAppFileChange(folderAbsPath)

  input.state.counters.folderId += 1
  const id = input.state.counters.folderId
  const now = Date.now()

  const folder = input.createFolder({
    id,
    name: input.name,
    now,
    orderIndex: input.getNextFolderOrder(input.state, input.parentId),
    parentId: input.parentId,
  })

  input.state.folders.push(folder)

  return {
    folder,
    folderRelativePath,
    id,
  }
}

export function getFolderPathsByDepth(
  folderPathMap: ReadonlyMap<number, string>,
  folderIds: Iterable<number>,
): string[] {
  return [...folderIds]
    .map(folderId => folderPathMap.get(folderId))
    .filter((folderPath): folderPath is string => !!folderPath)
    .sort((a, b) => depthOfRelativePath(b) - depthOfRelativePath(a))
}

// Каталог удаляемой папки может содержать доменные .md-файлы, которых нет в
// runtime: облачный плейсхолдер с другого устройства, файл со сбоем чтения
// при скане или созданный между сканом и удалением. Рекурсивное удаление
// физически уничтожило бы содержимое, которое пользователь даже не видел, —
// такое удаление отклоняется целиком (fail closed: ошибка обхода тоже
// блокирует, безопасно игнорируется только подтверждённый ENOENT). Известные
// дочерние записи проверяются отдельными preflight'ами вызывающих;
// не-доменные файлы (ассеты, служебные .meta.yaml) сканом не индексируются
// и удаление не блокируют — как и раньше.
export function assertNoUnknownDomainFiles(
  rootPath: string,
  folderPaths: string[],
  knownRelativeFilePaths: ReadonlySet<string>,
): void {
  const queue = folderPaths.map(folderPath =>
    path.join(rootPath, folderPath),
  )

  while (queue.length > 0) {
    const currentPath = queue.pop()!

    let entries
    try {
      entries = fs.readdirSync(currentPath, { withFileTypes: true })
    }
    catch (error) {
      // Каталог мог исчезнуть между построением списка и обходом; любая
      // другая ошибка (EIO, EACCES) означает, что содержимое неизвестно —
      // удалять его вслепую нельзя.
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        continue
      }
      throw error
    }

    for (const entry of entries) {
      const absolutePath = path.join(currentPath, entry.name)

      // Семантика доменного файла зеркалит scanner (listMarkdownFiles):
      // скрытые каталоги и файлы, как и не-lowercase `.md`, сканом не
      // индексируются — считать их доменными значило бы навсегда блокировать
      // удаление папки файлом, который никогда не появится в приложении.
      if (entry.name.startsWith('.')) {
        continue
      }

      if (entry.isDirectory()) {
        queue.push(absolutePath)
        continue
      }

      if (!entry.isFile() || !entry.name.endsWith('.md')) {
        continue
      }

      const relativePath = toPosixPath(path.relative(rootPath, absolutePath))
      if (knownRelativeFilePaths.has(relativePath)) {
        continue
      }

      if (getFileAvailability(absolutePath).isCloudPlaceholder) {
        enqueueCloudDownload(absolutePath)
      }
      throwCloudContentUnavailable()
    }
  }
}

// Метаданные папки и служебные файлы ОС: их потеря вместе с каталогом
// безопасна, остальное при удалении папки пропало бы безвозвратно.
const DISPOSABLE_FOLDER_FILE_NAMES = new Set([
  META_FILE_NAME,
  LEGACY_FOLDER_META_FILE_NAME,
  '.DS_Store',
  'Thumbs.db',
  'desktop.ini',
])

/**
 * Файлы в каталоге папки (рекурсивно), которые удаление папки уничтожило бы
 * без следа: не известные записи и не служебные файлы. Пути относительно rootPath.
 */
export function listUnmanagedFolderFiles(
  rootPath: string,
  folderPath: string,
  knownRelativeFilePaths: ReadonlySet<string>,
): string[] {
  const files: string[] = []
  const queue = [path.join(rootPath, folderPath)]

  while (queue.length > 0) {
    const currentPath = queue.pop()!

    let entries
    try {
      entries = fs.readdirSync(currentPath, { withFileTypes: true })
    }
    catch (error) {
      // Отсутствующий каталог терять нечего; любая другая ошибка означает,
      // что содержимое неизвестно, и пусть удаление не продолжается.
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        continue
      }
      throw error
    }

    for (const entry of entries) {
      const absolutePath = path.join(currentPath, entry.name)
      if (entry.isDirectory()) {
        queue.push(absolutePath)
      }
      else if (!DISPOSABLE_FOLDER_FILE_NAMES.has(entry.name)) {
        const relativePath = toPosixPath(path.relative(rootPath, absolutePath))
        if (!knownRelativeFilePaths.has(relativePath)) {
          files.push(relativePath)
        }
      }
    }
  }

  return files.sort()
}

export function removeFolderPathsFromDisk(
  rootPath: string,
  folderPaths: string[],
  options?: { ignoreErrors?: boolean },
): void {
  folderPaths.forEach((folderPath) => {
    const absolutePath = path.join(rootPath, folderPath)
    if (!fs.pathExistsSync(absolutePath)) {
      return
    }

    if (options?.ignoreErrors) {
      try {
        fs.removeSync(absolutePath)
        rememberAppFileChange(absolutePath)
        rememberAppFileChange(path.join(absolutePath, META_FILE_NAME))
        rememberAppFileChange(
          path.join(absolutePath, LEGACY_FOLDER_META_FILE_NAME),
        )
      }
      catch {
        // Non-critical cleanup
      }
      return
    }

    fs.removeSync(absolutePath)
    rememberAppFileChange(absolutePath)
    rememberAppFileChange(path.join(absolutePath, META_FILE_NAME))
    rememberAppFileChange(
      path.join(absolutePath, LEGACY_FOLDER_META_FILE_NAME),
    )
  })
}

export function assertFolderMoveTargetValid<TFolder extends FolderLike>(
  folders: TFolder[],
  folderId: number,
  targetParentId: number | null,
): void {
  if (targetParentId === null) {
    return
  }

  if (!findFolderByIdPure(folders, targetParentId)) {
    throwStorageError('FOLDER_NOT_FOUND', 'Parent folder not found')
  }

  // Папка-родитель самой себя выпала бы из дерева, а путь на диске зациклился бы.
  if (
    targetParentId === folderId
    || collectDescendantIds(folders, folderId).has(targetParentId)
  ) {
    throwStorageError(
      'INVALID_NAME',
      'Folder cannot be moved into its own subtree',
    )
  }
}

export function applyFolderParentAndOrder<TFolder extends FolderLike>(
  folders: TFolder[],
  folder: TFolder,
  targetParentId: number | null,
  targetOrderIndex: number,
): { parentChanged: boolean } {
  const currentParentId = folder.parentId
  const currentOrderIndex = folder.orderIndex

  reorderFolderSiblings(
    folders,
    folder.id,
    currentParentId,
    currentOrderIndex,
    targetParentId,
    targetOrderIndex,
  )
  folder.parentId = targetParentId
  folder.orderIndex = targetOrderIndex

  return { parentChanged: targetParentId !== currentParentId }
}

export function resolveFolderUpdateTargets<
  TFolder extends FolderLike,
  TInput extends {
    orderIndex?: unknown
    parentId?: number | null
  },
>(
  folder: TFolder,
  input: TInput,
  normalizeOrderIndex?: (value: unknown, fallback: number) => number,
): { targetOrderIndex: number, targetParentId: number | null } {
  const targetParentId
    = input.parentId !== undefined ? (input.parentId ?? null) : folder.parentId
  const targetOrderIndex
    = input.orderIndex !== undefined
      ? normalizeOrderIndex
        ? normalizeOrderIndex(input.orderIndex, folder.orderIndex)
        : ((input.orderIndex as number | null) ?? folder.orderIndex)
      : folder.orderIndex

  return {
    targetOrderIndex,
    targetParentId,
  }
}

export function moveFolderDirectoryOnDisk(
  rootPath: string,
  oldRelativePath: string,
  newRelativePath: string,
): void {
  if (!oldRelativePath || !newRelativePath) {
    return
  }

  const oldAbsolutePath = path.join(rootPath, oldRelativePath)
  if (!fs.pathExistsSync(oldAbsolutePath)) {
    return
  }

  const newAbsolutePath = path.join(rootPath, newRelativePath)
  fs.ensureDirSync(path.dirname(newAbsolutePath))
  fs.moveSync(oldAbsolutePath, newAbsolutePath, { overwrite: false })
  rememberAppFileChange(oldAbsolutePath)
  rememberAppFileChange(newAbsolutePath)
}

export function replaceSubtreePathPrefix(
  filePath: string,
  oldFolderPath: string,
  newFolderPath: string,
): string {
  if (!oldFolderPath || !newFolderPath) {
    return filePath
  }

  const oldFolderPrefix = `${oldFolderPath}/`
  if (!filePath.startsWith(oldFolderPrefix)) {
    return filePath
  }

  return `${newFolderPath}${filePath.slice(oldFolderPath.length)}`
}

export function updateChildEntityPaths<
  TEntity extends { filePath: string },
>(input: {
  entries: TEntity[]
  shouldUpdate?: (entry: TEntity) => boolean
  getNextPath: (entry: TEntity, previousPath: string) => string
  onPathUpdated?: (
    entry: TEntity,
    previousPath: string,
    nextPath: string,
  ) => void
}): void {
  input.entries.forEach((entry) => {
    if (input.shouldUpdate && !input.shouldUpdate(entry)) {
      return
    }

    const previousPath = entry.filePath
    const nextPath = input.getNextPath(entry, previousPath)

    if (!nextPath || nextPath === previousPath) {
      return
    }

    entry.filePath = nextPath
    input.onPathUpdated?.(entry, previousPath, nextPath)
  })
}
