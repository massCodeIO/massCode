import type { ChokidarOptions, FSWatcher } from 'chokidar'
import type { NotesPaths, NotesRuntimeCache } from './notes/runtime'
import type { StorageSyncedSpace } from './runtime/shared/vaultReconcile'
import path from 'node:path'
import { importEsm, log } from '../../../utils'
import {
  clearResolvedFailedCloudPath,
  configureCloudDownloads,
  getPendingCloudPaths,
  resetCloudDownloads,
} from './cloudDownloads'
import { wasRecentAppDrawingChange } from './drawings'
import {
  getHttpPaths,
  type HttpPaths,
  peekHttpRuntimeCache,
  resetHttpRuntimeCache,
  syncHttpRuntimeWithDisk,
} from './http'
import {
  getNotesAssetNameFromAbsolutePath,
  getNotesPaths,
  parseNotesAssetName,
  peekNotesRuntimeCache,
  refreshPendingNoteFiles,
  resetNotesPathsCache,
  resetNotesRuntimeCache,
  scheduleNotesAssetsMigration,
  syncNoteFileWithDisk,
  syncNotesRuntimeWithDisk,
} from './notes/runtime'
import { broadcastNotesAssetReady } from './notesAssetEvents'
import {
  ensureStateFile,
  getPaths,
  getVaultPath,
  type MarkdownRuntimeCache,
  type Paths,
  peekRuntimeCache,
  refreshPendingSnippetFiles,
  resetPathsCache,
  resetRuntimeCache,
  syncRuntimeWithDisk,
  syncSnippetFileWithDisk,
} from './runtime'
import { wasRecentAppFileChange } from './runtime/shared/appChanges'
import { getFileAvailability } from './runtime/shared/cloudFiles'
import { isCloudFileNotDownloadedError } from './runtime/shared/guardedRead'
import {
  flushPendingStateWritesOrThrow,
  resetStateWriter,
} from './runtime/shared/stateWriter'
import { broadcastStorageSynced } from './runtime/shared/vaultReconcile'
import {
  getManagedNotesAssetName,
  getWatchPathSpaceId,
  isCodeWatchPath,
  isDrawingsWatchPath,
  isHttpWatchPath,
  isManagedNotesAssetsPath,
  isMathWatchPath,
  isNotesWatchPath,
  isSpaceSyncRelevantPath,
  normalizeRelativeWatchPath,
  shouldIgnoreWatchPath,
  toCodeRelativePath,
  toNotesRelativePath,
} from './watcherPaths'

// Above this number of buffered file changes an incremental per-file sync
// is unlikely to beat one full re-read, so the watcher escalates instead.
const MAX_PENDING_SYNC_FILE_PATHS = 25
// Верхняя граница дебаунса: даже под непрерывным потоком событий буфер
// изменений сбрасывается не реже, чем раз в эту паузу. Значение балансирует
// отзывчивость UI и стоимость sync-циклов во время шторма фоновых докачек.
const MAX_PENDING_SYNC_AGE_MS = 2_000

// Пауза между проходами self-heal: перепроверка недокачанных записей после
// того, как облако (особенно iCloud) материализовало файлы без fs-событий.
const CLOUD_REFRESH_INTERVAL_MS = 3_000

let markdownWatcher: FSWatcher | null = null
let markdownWatchTimer: NodeJS.Timeout | null = null
let pendingSyncSince: number | null = null
let cloudRefreshTimer: NodeJS.Timeout | null = null
let watchedVaultPath: string | null = null
const pendingCodeFilePaths = new Set<string>()
const pendingNoteFilePaths = new Set<string>()
let hasPendingFullSync = false
let hasPendingMathSync = false
let hasPendingNotesSync = false
let hasPendingHttpSync = false
let hasPendingDrawingsSync = false
let watcherStartToken = 0
let chokidarWatchLoader: Promise<ChokidarWatch> | null = null
let preparedCloudVaultPath: string | null = null
let preparedWatcherStartToken: number | null = null

type ChokidarWatch = (
  path: string | readonly string[],
  options?: ChokidarOptions,
) => FSWatcher

async function getChokidarWatch(): Promise<ChokidarWatch> {
  if (chokidarWatchLoader) {
    return chokidarWatchLoader
  }

  chokidarWatchLoader = importEsm('chokidar')
    .then((module) => {
      const chokidarModule = module as {
        default?: {
          watch?: unknown
        }
        watch?: unknown
      }
      const watch = chokidarModule.default?.watch || chokidarModule.watch

      if (typeof watch !== 'function') {
        throw new TypeError('chokidar.watch is not available')
      }

      return watch as ChokidarWatch
    })
    .catch((error) => {
      chokidarWatchLoader = null
      throw error
    })

  return chokidarWatchLoader
}

function syncChangedSnippetFiles(
  paths: Paths,
  changedFilePaths: string[],
): MarkdownRuntimeCache {
  let nextCache: MarkdownRuntimeCache | null = null

  for (const changedFilePath of changedFilePaths) {
    nextCache = syncSnippetFileWithDisk(paths, changedFilePath)
    if (!nextCache) {
      return syncRuntimeWithDisk(paths)
    }
  }

  return nextCache ?? syncRuntimeWithDisk(paths)
}

function syncChangedNoteFiles(
  notesPaths: NotesPaths,
  changedFilePaths: string[],
): NotesRuntimeCache {
  let nextCache: NotesRuntimeCache | null = null

  for (const changedFilePath of changedFilePaths) {
    nextCache = syncNoteFileWithDisk(notesPaths, changedFilePath)
    if (!nextCache) {
      return syncNotesRuntimeWithDisk(notesPaths)
    }
  }

  return nextCache ?? syncNotesRuntimeWithDisk(notesPaths)
}

function scheduleStateSync(
  vaultRootPath: string,
  paths: Paths,
  changedPath: string | null,
  forceFullSync = false,
): void {
  if (isManagedNotesAssetsPath(changedPath)) {
    const managedAssetName = getManagedNotesAssetName(changedPath)
    const parsedAsset = managedAssetName
      ? parseNotesAssetName(managedAssetName)
      : null
    if (parsedAsset) {
      broadcastNotesAssetReady(parsedAsset.fileName)
    }
    return
  }

  const changedSpaceId = getWatchPathSpaceId(changedPath)
  if (changedPath && !changedSpaceId) {
    return
  }

  if (changedPath && !forceFullSync && !isSpaceSyncRelevantPath(changedPath)) {
    return
  }

  const changedNotesPath = isNotesWatchPath(changedPath)
  const changedCodePath = isCodeWatchPath(changedPath)
  const changedMathPath = isMathWatchPath(changedPath)
  const changedHttpPath = isHttpWatchPath(changedPath)
  const changedDrawingsPath = isDrawingsWatchPath(changedPath)
  const changedCodeRelativePath
    = changedPath && changedCodePath ? toCodeRelativePath(changedPath) : null

  // Echoes of the app's own file writes are skipped entirely: the runtime
  // caches were already updated by the storage layer before the write.
  const isAppEcho
    = changedPath !== null
      && (changedNotesPath
        || changedCodePath
        || changedHttpPath
        || changedMathPath)
      && wasRecentAppFileChange(path.join(vaultRootPath, changedPath))
  const isDrawingEcho
    = changedPath !== null
      && changedDrawingsPath
      && wasRecentAppDrawingChange(vaultRootPath, changedPath)

  if (isAppEcho || isDrawingEcho) {
    return
  }

  if (changedNotesPath) {
    const changedNoteRelativePath
      = changedPath && !forceFullSync ? toNotesRelativePath(changedPath) : null

    if (changedNoteRelativePath) {
      pendingNoteFilePaths.add(changedNoteRelativePath)
      if (pendingNoteFilePaths.size > MAX_PENDING_SYNC_FILE_PATHS) {
        hasPendingNotesSync = true
      }
    }
    else {
      hasPendingNotesSync = true
    }
  }

  if (changedMathPath) {
    hasPendingMathSync = true
  }

  if (changedHttpPath) {
    hasPendingHttpSync = true
  }

  if (changedDrawingsPath) {
    hasPendingDrawingsSync = true
  }

  if (changedNotesPath) {
    // Notes space has separate runtime cache sync path.
  }
  else if (changedMathPath) {
    // Math space has no main-process cache to sync; broadcast only.
  }
  else if (changedHttpPath) {
    // HTTP space has separate runtime cache sync path.
  }
  else if (changedDrawingsPath) {
    // Drawings space has no main-process cache to sync; broadcast only.
  }
  else if (forceFullSync || !changedPath) {
    hasPendingFullSync = true

    if (forceFullSync && !changedPath) {
      hasPendingNotesSync = true
      hasPendingHttpSync = true
      hasPendingDrawingsSync = true
    }
  }
  else if (changedCodeRelativePath) {
    pendingCodeFilePaths.add(changedCodeRelativePath)
    if (pendingCodeFilePaths.size > MAX_PENDING_SYNC_FILE_PATHS) {
      hasPendingFullSync = true
    }
  }
  else if (!changedNotesPath) {
    hasPendingFullSync = true
    hasPendingNotesSync = true
  }

  if (markdownWatchTimer) {
    clearTimeout(markdownWatchTimer)
    markdownWatchTimer = null
  }

  if (pendingSyncSince === null) {
    pendingSyncSince = Date.now()
  }

  const runScheduledSync = (): void => {
    markdownWatchTimer = null
    pendingSyncSince = null

    try {
      const previousCache = peekRuntimeCache()
      const previousNotesCache = peekNotesRuntimeCache()
      const previousHttpCache = peekHttpRuntimeCache()
      const changedCodeFilePaths = hasPendingFullSync
        ? null
        : [...pendingCodeFilePaths]
      const changedNoteFilePaths = hasPendingNotesSync
        ? null
        : [...pendingNoteFilePaths]
      const shouldNotifyMath = hasPendingMathSync
      const shouldNotifyDrawings = hasPendingDrawingsSync
      const shouldSyncCode
        = hasPendingFullSync
          || (changedCodeFilePaths !== null && changedCodeFilePaths.length > 0)
      const shouldSyncNotes
        = hasPendingNotesSync
          || (changedNoteFilePaths !== null && changedNoteFilePaths.length > 0)
      const shouldSyncHttp = hasPendingHttpSync

      hasPendingFullSync = false
      hasPendingMathSync = false
      hasPendingNotesSync = false
      hasPendingHttpSync = false
      hasPendingDrawingsSync = false
      pendingCodeFilePaths.clear()
      pendingNoteFilePaths.clear()

      let nextCache = previousCache
      if (shouldSyncCode) {
        nextCache
          = changedCodeFilePaths && changedCodeFilePaths.length > 0
            ? syncChangedSnippetFiles(paths, changedCodeFilePaths)
            : syncRuntimeWithDisk(paths)
      }

      let nextNotesCache = previousNotesCache
      if (shouldSyncNotes) {
        const notesPaths = getNotesPaths(vaultRootPath)
        nextNotesCache
          = changedNoteFilePaths && changedNoteFilePaths.length > 0
            ? syncChangedNoteFiles(notesPaths, changedNoteFilePaths)
            : syncNotesRuntimeWithDisk(notesPaths)
      }

      const nextHttpCache = shouldSyncHttp
        ? syncHttpRuntimeWithDisk(getHttpPaths(vaultRootPath))
        : previousHttpCache

      const hasCodeChanges
        = shouldSyncCode && (!previousCache || nextCache !== previousCache)
      const hasNotesChanges
        = shouldSyncNotes
          && (!previousNotesCache || nextNotesCache !== previousNotesCache)
      const hasMathChanges = shouldNotifyMath
      const hasDrawingsChanges = shouldNotifyDrawings
      const hasHttpChanges
        = shouldSyncHttp
          && (!previousHttpCache || nextHttpCache !== previousHttpCache)

      const changedSpaces: StorageSyncedSpace[] = []
      if (hasCodeChanges)
        changedSpaces.push('code')
      if (hasNotesChanges)
        changedSpaces.push('notes')
      if (hasMathChanges)
        changedSpaces.push('math')
      if (hasHttpChanges)
        changedSpaces.push('http')
      if (hasDrawingsChanges)
        changedSpaces.push('drawings')

      if (changedSpaces.length > 0) {
        broadcastStorageSynced(changedSpaces)
      }
    }
    catch (error) {
      log('storage:markdown:watcher-sync', error)
    }
  }

  // Дебаунс с верхней границей: при непрерывном потоке событий (например,
  // массовая фоновая докачка из облака даёт завершения чаще, чем раз в
  // 250 мс) чистый дебаунс откладывал бы синк и обновление UI бесконечно.
  if (Date.now() - pendingSyncSince >= MAX_PENDING_SYNC_AGE_MS) {
    runScheduledSync()
    return
  }

  markdownWatchTimer = setTimeout(runScheduledSync, 250)
}

// Самоисцеляющийся цикл: пока есть недокачанные файлы, раз в интервал
// перечитывает те записи, чьи файлы уже стали доступны (облако могло
// материализовать их без fs-события). Останавливается, когда pending нет.
function scheduleCloudRefresh(
  vaultRootPath: string,
  paths: Paths,
  notesPaths: NotesPaths,
  httpPaths: HttpPaths,
): void {
  if (cloudRefreshTimer) {
    return
  }

  cloudRefreshTimer = setTimeout(() => {
    cloudRefreshTimer = null

    const changedSpaces: StorageSyncedSpace[] = []
    let remaining = 0

    try {
      const codeResult = refreshPendingSnippetFiles(paths)
      const notesResult = refreshPendingNoteFiles(notesPaths)
      let codeChanged = codeResult.changed
      let notesChanged = notesResult.changed
      let hasReadyHttpFile = false
      let hasReadyDrawingFile = false
      let remainingExtra = 0

      // HTTP и drawings не хранят pending-флаг на записях, а новые
      // недокачанные code/notes файлы могут отсутствовать в индексе (их
      // frontmatter-id был unreadable). Также очищаем failedAtByPath для
      // файлов, которые облако материализовало позже — иначе HTTP делал бы
      // полный ресинк каждые 3 с до истечения 10-минутного cooldown.
      const codeCache = peekRuntimeCache()
      const notesCache = peekNotesRuntimeCache()
      for (const candidatePath of getPendingCloudPaths()) {
        const rel = normalizeRelativeWatchPath(vaultRootPath, candidatePath)
        if (!rel) {
          continue
        }

        const availability = getFileAvailability(candidatePath)

        if (isHttpWatchPath(rel)) {
          if (availability.isCloudPlaceholder) {
            remainingExtra += 1
          }
          else {
            clearResolvedFailedCloudPath(candidatePath)
            hasReadyHttpFile = true
          }
        }
        else if (isDrawingsWatchPath(rel)) {
          if (availability.isCloudPlaceholder) {
            remainingExtra += 1
          }
          else {
            clearResolvedFailedCloudPath(candidatePath)
            hasReadyDrawingFile = true
          }
        }
        else if (isCodeWatchPath(rel)) {
          const codeRel = toCodeRelativePath(rel)
          const indexedEntry = codeRel
            ? codeCache?.state.snippets.find(item => item.filePath === codeRel)
            : undefined
          const isTrackedPending = indexedEntry
            ? Boolean(
                codeCache?.snippetById.get(indexedEntry.id)
                  ?.pendingCloudDownload,
              )
            : false

          if (availability.isCloudPlaceholder) {
            if (!isTrackedPending) {
              remainingExtra += 1
            }
          }
          else {
            clearResolvedFailedCloudPath(candidatePath)
            if (
              codeRel
              && codeRel.toLowerCase().endsWith('.md')
              && !indexedEntry
            ) {
              const beforeCodeCache = peekRuntimeCache()
              const nextCodeCache = syncSnippetFileWithDisk(paths, codeRel)
              if (nextCodeCache && nextCodeCache !== beforeCodeCache) {
                codeChanged = true
              }
            }
          }
        }
        else if (isNotesWatchPath(rel)) {
          const noteRel = toNotesRelativePath(rel)
          const indexedEntry = noteRel
            ? notesCache?.state.notes.find(item => item.filePath === noteRel)
            : undefined
          const isTrackedPending = indexedEntry
            ? Boolean(
                notesCache?.noteById.get(indexedEntry.id)?.pendingCloudDownload,
              )
            : false

          if (availability.isCloudPlaceholder) {
            if (!isTrackedPending) {
              remainingExtra += 1
            }
          }
          else {
            clearResolvedFailedCloudPath(candidatePath)
            if (
              noteRel
              && noteRel.toLowerCase().endsWith('.md')
              && !indexedEntry
            ) {
              const beforeNotesCache = peekNotesRuntimeCache()
              const nextNotesCache = syncNoteFileWithDisk(notesPaths, noteRel)
              if (nextNotesCache && nextNotesCache !== beforeNotesCache) {
                notesChanged = true
              }
            }
          }
        }
      }

      if (codeChanged)
        changedSpaces.push('code')
      if (notesChanged)
        changedSpaces.push('notes')
      if (hasReadyHttpFile) {
        syncHttpRuntimeWithDisk(httpPaths)
        changedSpaces.push('http')
      }
      if (hasReadyDrawingFile) {
        changedSpaces.push('drawings')
      }
      remaining = codeResult.remaining + notesResult.remaining + remainingExtra
    }
    catch (error) {
      log('storage:markdown:cloud-refresh', error)
    }

    if (changedSpaces.length > 0) {
      broadcastStorageSynced(changedSpaces)
    }

    if (remaining > 0) {
      scheduleCloudRefresh(vaultRootPath, paths, notesPaths, httpPaths)
    }
  }, CLOUD_REFRESH_INTERVAL_MS)
}

export function stopMarkdownWatcher(): void {
  // Flush while cloud exemptions still identify app-written files as local.
  // Any unresolved write leaves the watcher and all retry state untouched.
  flushPendingStateWritesOrThrow()

  watcherStartToken += 1
  preparedCloudVaultPath = null
  preparedWatcherStartToken = null

  if (markdownWatchTimer) {
    clearTimeout(markdownWatchTimer)
    markdownWatchTimer = null
  }

  if (cloudRefreshTimer) {
    clearTimeout(cloudRefreshTimer)
    cloudRefreshTimer = null
  }

  pendingSyncSince = null

  if (markdownWatcher) {
    void markdownWatcher.close()
    markdownWatcher = null
  }

  watchedVaultPath = null
  pendingCodeFilePaths.clear()
  pendingNoteFilePaths.clear()
  hasPendingFullSync = false
  hasPendingMathSync = false
  hasPendingNotesSync = false
  hasPendingHttpSync = false
  hasPendingDrawingsSync = false
  resetRuntimeCache()
  resetNotesRuntimeCache()
  resetHttpRuntimeCache()
  resetPathsCache()
  resetNotesPathsCache()
  resetStateWriter()
  resetCloudDownloads()
}

function initializeMarkdownWatcher(vaultRootPath: string): void {
  const canReusePreparedCloudQueue
    = preparedCloudVaultPath === vaultRootPath
      && preparedWatcherStartToken === watcherStartToken
      && markdownWatcher === null
      && watchedVaultPath === null

  // Право сохранить раннюю очередь одноразовое: повторный start, даже пока
  // первый ещё ждёт chokidar или cloud bootstrap, снова проходит stop/reset.
  preparedCloudVaultPath = null
  preparedWatcherStartToken = null

  const paths = getPaths(vaultRootPath)
  const runtimeCache = peekRuntimeCache()
  const notesPaths = getNotesPaths(vaultRootPath)
  const notesRuntimeCache = peekNotesRuntimeCache()
  const httpPaths = getHttpPaths(vaultRootPath)
  const httpRuntimeCache = peekHttpRuntimeCache()

  if (markdownWatcher && watchedVaultPath === vaultRootPath) {
    if (!runtimeCache || runtimeCache.paths.vaultPath !== paths.vaultPath) {
      ensureStateFile(paths)
      syncRuntimeWithDisk(paths)
    }

    if (
      !notesRuntimeCache
      || notesRuntimeCache.paths.notesRoot !== notesPaths.notesRoot
    ) {
      syncNotesRuntimeWithDisk(notesPaths)
    }

    if (
      !httpRuntimeCache
      || httpRuntimeCache.paths.httpRoot !== httpPaths.httpRoot
    ) {
      syncHttpRuntimeWithDisk(httpPaths)
    }

    return
  }

  if (!canReusePreparedCloudQueue) {
    stopMarkdownWatcher()
  }

  // Обработчик регистрируется до первых сканов: они уже могут ставить
  // облачные плейсхолдеры в очередь докачки. Докачанный файл проходит через
  // общий инкрементальный sync-конвейер watcher, как внешнее изменение.
  // onQueueActivity взводит self-heal: он перепроверяет недокачанные записи
  // напрямую (stat), не полагаясь на fs-события, которых материализация
  // iCloud не порождает (mtime/size не меняются при докачке контента).
  configureCloudDownloads({
    onDownloaded: (absolutePath) => {
      const assetName = getNotesAssetNameFromAbsolutePath(
        notesPaths,
        absolutePath,
      )
      if (assetName) {
        broadcastNotesAssetReady(assetName)
        const notesCache = peekNotesRuntimeCache()
        if (notesCache?.paths.notesRoot === notesPaths.notesRoot) {
          scheduleNotesAssetsMigration(notesCache)
        }
        return
      }

      const relativeWatchPath = normalizeRelativeWatchPath(
        vaultRootPath,
        absolutePath,
      )

      if (!relativeWatchPath) {
        return
      }

      scheduleStateSync(
        vaultRootPath,
        paths,
        relativeWatchPath,
        false,
      )
    },
    onQueueActivity: () => {
      scheduleCloudRefresh(vaultRootPath, paths, notesPaths, httpPaths)
    },
  })

  ensureStateFile(paths)

  // Первичный скан каждого пространства падает независимо: недокачанный
  // служебный файл (state, метаданные) прерывает только свой скан, а
  // watcher всё равно запускается. Кэш заполнится после фоновой докачки
  // или первого успешного обращения через API.
  const syncSafely = (label: string, sync: () => unknown): void => {
    try {
      sync()
    }
    catch (error) {
      log(`storage:markdown:initial-sync:${label}`, error)
    }
  }

  syncSafely('code', () => syncRuntimeWithDisk(paths))
  syncSafely('notes', () => syncNotesRuntimeWithDisk(notesPaths))
  syncSafely('http', () => syncHttpRuntimeWithDisk(httpPaths))

  const startToken = ++watcherStartToken

  void getChokidarWatch()
    .then((watch) => {
      if (startToken !== watcherStartToken) {
        return
      }

      const watcher = watch(vaultRootPath, {
        awaitWriteFinish: {
          pollInterval: 100,
          stabilityThreshold: 200,
        },
        ignoreInitial: true,
        ignored: (watchPath: string) =>
          shouldIgnoreWatchPath(vaultRootPath, watchPath),
        persistent: true,
      })

      watcher
        .on('add', (changedPath: string) => {
          scheduleStateSync(
            vaultRootPath,
            paths,
            normalizeRelativeWatchPath(vaultRootPath, changedPath),
          )
        })
        .on('change', (changedPath: string) => {
          scheduleStateSync(
            vaultRootPath,
            paths,
            normalizeRelativeWatchPath(vaultRootPath, changedPath),
          )
        })
        .on('unlink', (changedPath: string) => {
          const relativePath = normalizeRelativeWatchPath(
            vaultRootPath,
            changedPath,
          )
          if (isManagedNotesAssetsPath(relativePath)) {
            return
          }
          scheduleStateSync(vaultRootPath, paths, relativePath)
        })
        .on('addDir', (changedPath: string) => {
          scheduleStateSync(
            vaultRootPath,
            paths,
            normalizeRelativeWatchPath(vaultRootPath, changedPath),
            true,
          )
        })
        .on('unlinkDir', (changedPath: string) => {
          const relativePath = normalizeRelativeWatchPath(
            vaultRootPath,
            changedPath,
          )
          if (isManagedNotesAssetsPath(relativePath)) {
            return
          }
          scheduleStateSync(vaultRootPath, paths, relativePath, true)
        })
        .on('error', (error: unknown) => {
          log('storage:markdown:watcher-error', error)
        })

      if (startToken !== watcherStartToken) {
        void watcher.close()
        return
      }

      markdownWatcher = watcher
      watchedVaultPath = vaultRootPath
    })
    .catch((error) => {
      if (startToken === watcherStartToken) {
        watchedVaultPath = null
      }

      log('storage:markdown:watcher-start', error)
    })
}

function configureCloudBootstrapRecovery(vaultRootPath: string): void {
  const expectedStartToken = watcherStartToken
  let isRetryScheduled = false

  const scheduleRetry = (): void => {
    if (isRetryScheduled) {
      return
    }

    isRetryScheduled = true
    setImmediate(() => {
      isRetryScheduled = false

      if (
        watcherStartToken !== expectedStartToken
        || getVaultPath() !== vaultRootPath
      ) {
        return
      }

      try {
        if (tryStartMarkdownWatcher(vaultRootPath)) {
          broadcastStorageSynced()
        }
      }
      catch (error) {
        log('storage:markdown:watcher-hydration-retry', error)
      }
    })
  }

  configureCloudDownloads({
    onDownloaded: scheduleRetry,
    onQueueActivity: () => {},
  })

  // Файл мог материализоваться между первым stat и постановкой callback.
  // Если очередь уже пуста, один отложенный retry закрывает это окно без
  // polling-loop во время обычной активной загрузки.
  if (getPendingCloudPaths().length === 0) {
    scheduleRetry()
  }
}

function tryStartMarkdownWatcher(vaultRootPath: string): boolean {
  try {
    initializeMarkdownWatcher(vaultRootPath)
    return true
  }
  catch (error) {
    if (!isCloudFileNotDownloadedError(error)) {
      throw error
    }

    // Разрешение legacy-layout может найти offloaded state до регистрации
    // обычных watcher callbacks. Сохраняем загрузку и повторяем startup,
    // когда облачный провайдер материализует файл.
    configureCloudBootstrapRecovery(vaultRootPath)
    return false
  }
}

export function startMarkdownWatcher(): void {
  tryStartMarkdownWatcher(getVaultPath())
}

export function prepareMarkdownWatcher(): void {
  if (
    markdownWatcher
    || watchedVaultPath
    || preparedCloudVaultPath
    || watcherStartToken !== 0
  ) {
    return
  }

  const vaultRootPath = getVaultPath()
  const notesPaths = getNotesPaths(vaultRootPath)

  configureCloudDownloads({
    onDownloaded: (absolutePath) => {
      const assetName = getNotesAssetNameFromAbsolutePath(
        notesPaths,
        absolutePath,
      )
      if (assetName) {
        broadcastNotesAssetReady(assetName)
      }
    },
    onQueueActivity: () => {},
  })

  preparedCloudVaultPath = vaultRootPath
  preparedWatcherStartToken = watcherStartToken
}
