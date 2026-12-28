import type { RuntimeInfo } from '../../types/ipc'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { app, BrowserWindow, clipboard, shell } from 'electron'
import {
  moveIndexVault,
  warmSemanticIndex,
} from '../../ai/semantic/vectorIndex'
import {
  generateIntegrationToken,
  revokeIntegrationToken,
} from '../../api/integrations/auth'
import {
  getCurrencyRates,
  refreshCryptoRatesForced,
  refreshFiatRatesForced,
} from '../../currencyRates'
import { refreshDockBadge, scheduleDockBadgeRefresh } from '../../dockBadge'
import { moveSecretsToVault } from '../../http/secrets'
import i18n from '../../i18n'
import { activateLicense } from '../../license'
import { requestLifecycleAction } from '../../lifecycle'
import {
  enqueueCloudDownload,
  getCloudDownloadStatus,
} from '../../storage/providers/markdown/cloudDownloads'
import {
  getHttpPaths,
  getHttpRuntimeCache,
} from '../../storage/providers/markdown/http'
import {
  findNoteById,
  getNotesFolderPathById,
  getNotesPaths,
  getNotesRuntimeCache,
} from '../../storage/providers/markdown/notes/runtime'
import {
  findSnippetById,
  getPaths,
  getRuntimeCache,
} from '../../storage/providers/markdown/runtime'
import {
  assertMovePathsValid,
  findVaultCloudPlaceholders,
  getDirectoryState,
  moveVault,
} from '../../storage/providers/markdown/runtime/moveVault'
import { getVaultPath } from '../../storage/providers/markdown/runtime/paths'
import { getICloudSyncStatus } from '../../storage/providers/markdown/runtime/shared/icloudContainer'
import {
  startMarkdownWatcher,
  stopMarkdownWatcher,
} from '../../storage/providers/markdown/watcher'
import { store } from '../../store'
import { runTasksCleanupWithUndo, undoTasksCleanup } from '../../tasks'
import {
  checkForUpdatesFromMenu,
  installDownloadedUpdate,
} from '../../updates'
import { log } from '../../utils'
import { handleTrustedIpc, isAllowedExternalUrl } from '../trustedSender'

function setVaultPathAndRestartWatcher(vaultPath: string): void {
  const previousVaultPath = store.preferences.get('storage.vaultPath') as
    | string
    | null
    | undefined

  // Сначала останавливаем watcher: pending-записи flush'ятся в текущий vault,
  // а cloud callbacks больше не используют захваченные пути старого vault.
  stopMarkdownWatcher()

  try {
    store.preferences.set('storage.vaultPath', vaultPath)
    startMarkdownWatcher()
    scheduleDockBadgeRefresh()
  }
  catch (error) {
    // Не оставляем приложение на частично запущенном watcher нового vault:
    // возвращаем прежнюю настройку и восстанавливаем старый watcher.
    try {
      stopMarkdownWatcher()
      store.preferences.set('storage.vaultPath', previousVaultPath ?? null)
      startMarkdownWatcher()
    }
    catch (recoveryError) {
      log('storage:markdown:vault-switch-recovery', recoveryError)
    }

    throw error
  }
}

// Корпус и векторы привязаны к vault: встроенная модель индексирует новый сразу, сервер эмбеддингов
// по-прежнему на первом поиске. Сбой прогрева не должен превращать уже выполненную смену vault в ошибку.
function warmSemanticIndexForNewVault(): void {
  try {
    warmSemanticIndex()
  }
  catch (error) {
    log('ai:semantic:vault-switch', error)
  }
}

function moveVaultAndRestartWatcher(
  sourcePath: string,
  targetPath: string,
): void {
  const validated = assertMovePathsValid(sourcePath, targetPath)
  const placeholders = findVaultCloudPlaceholders(validated.sourcePath)
  if (placeholders.length > 0) {
    for (const filePath of placeholders) {
      enqueueCloudDownload(filePath)
    }
    throw new Error(
      `CLOUD_FILE_NOT_DOWNLOADED:Cannot move the vault while ${placeholders.length} cloud file(s) are not downloaded locally. Wait for downloads to finish and try again.`,
    )
  }

  // Flush обязан произойти до физического переноса, иначе отложенная запись
  // способна заново создать state-файл в старом каталоге.
  stopMarkdownWatcher()

  try {
    moveVault(sourcePath, targetPath)
  }
  catch (error) {
    // Путь в preferences ещё не менялся — возвращаем watcher старого vault.
    try {
      startMarkdownWatcher()
    }
    catch (recoveryError) {
      log('storage:markdown:vault-move-recovery', recoveryError)
    }

    throw error
  }

  store.preferences.set('storage.vaultPath', targetPath)
  // Значения секретов HTTP-окружений лежат вне vault и привязаны к его пути:
  // переносим их следом, иначе после переезда они станут «не заданы».
  // Best-effort: потерянные секреты пользователь может ввести заново, а вот
  // приложение без watcher из-за сбоя записи в store чинится только рестартом.
  try {
    moveSecretsToVault(sourcePath, targetPath)
  }
  catch (error) {
    log('storage:markdown:vault-move-secrets', error)
  }

  try {
    startMarkdownWatcher()
    scheduleDockBadgeRefresh()
  }
  catch (error) {
    // Файлы уже перенесены, поэтому откат пути небезопасен. Чистый повтор
    // восстанавливает watcher после частично выполненного startup.
    try {
      stopMarkdownWatcher()
      startMarkdownWatcher()
      scheduleDockBadgeRefresh()
      return
    }
    catch (recoveryError) {
      log('storage:markdown:vault-move-watcher-recovery', recoveryError)
    }

    throw error
  }
}

export function registerSystemHandlers() {
  const mainOnly = { mainWindowOnly: true } as const

  handleTrustedIpc(
    'system:runtime-info',
    (): RuntimeInfo => ({
      electron: process.versions.electron,
      chrome: process.versions.chrome,
      node: process.versions.node,
      v8: process.versions.v8,
      os: `${os.type()} ${os.arch()} ${os.release()}`,
    }),
  )

  handleTrustedIpc(
    'system:check-for-updates',
    event =>
      checkForUpdatesFromMenu(BrowserWindow.fromWebContents(event.sender)),
    mainOnly,
  )

  handleTrustedIpc('system:clipboard-write-text', (_, value: string) => {
    if (typeof value !== 'string')
      throw new Error(i18n.t('messages:error.copyFailed'))

    return clipboard.writeText(value)
  })

  handleTrustedIpc(
    'system:tasks-cleanup',
    (_, payload: { vault: string }) => runTasksCleanupWithUndo(payload.vault),
    mainOnly,
  )
  handleTrustedIpc(
    'system:tasks-cleanup-undo',
    (_, payload: { id: string }) => undoTasksCleanup(payload.id),
    mainOnly,
  )
  handleTrustedIpc(
    'system:activate-license',
    (_, payload: { key: string }) => {
      return activateLicense(payload.key)
    },
    mainOnly,
  )

  // Текущий статус фоновой докачки облачных плейсхолдеров: renderer
  // запрашивает его при старте, дальше обновления приходят событием
  // system:cloud-download-progress.
  handleTrustedIpc(
    'system:cloud-download-status',
    () => {
      return getCloudDownloadStatus()
    },
    mainOnly,
  )

  handleTrustedIpc(
    'system:install-update',
    () => installDownloadedUpdate(),
    mainOnly,
  )

  handleTrustedIpc(
    'system:api-token-generate',
    () => {
      return generateIntegrationToken()
    },
    mainOnly,
  )

  handleTrustedIpc(
    'system:api-token-revoke',
    () => {
      revokeIntegrationToken()
      return true
    },
    mainOnly,
  )

  handleTrustedIpc('system:currency-rates', () => {
    return getCurrencyRates()
  })

  handleTrustedIpc('system:currency-rates-refresh', () => {
    return refreshFiatRatesForced()
  })

  handleTrustedIpc('system:crypto-rates-refresh', () => {
    return refreshCryptoRatesForced()
  })

  handleTrustedIpc(
    'system:refresh-dock-badge',
    () => {
      return refreshDockBadge()
    },
    mainOnly,
  )

  handleTrustedIpc(
    'system:get-directory-state',
    (_, payload: { path: string }) => {
      return getDirectoryState(payload.path)
    },
    mainOnly,
  )

  handleTrustedIpc(
    'system:get-icloud-sync-status',
    () => {
      return getICloudSyncStatus(getVaultPath())
    },
    mainOnly,
  )

  handleTrustedIpc(
    'system:set-vault-path',
    (_, payload: { vaultPath: string, expectedVault?: string }) => {
      if (
        payload.expectedVault !== undefined
        && payload.expectedVault !== getVaultPath()
      ) {
        throw new Error(i18n.t('ai.native.stale'))
      }
      if (typeof payload?.vaultPath !== 'string' || !payload.vaultPath.trim()) {
        throw new Error(i18n.t('messages:error.vaultPathRequired'))
      }

      setVaultPathAndRestartWatcher(payload.vaultPath)
      warmSemanticIndexForNewVault()

      return { vaultPath: payload.vaultPath }
    },
    mainOnly,
  )

  handleTrustedIpc(
    'system:move-vault',
    (_, payload: { targetPath: string, expectedVault?: string }) => {
      const sourcePath = getVaultPath()
      if (
        payload.expectedVault !== undefined
        && payload.expectedVault !== sourcePath
      ) {
        throw new Error(i18n.t('ai.native.stale'))
      }

      moveVaultAndRestartWatcher(sourcePath, payload.targetPath)
      // Прогрев после переноса индекса, иначе прогон нового vault успел бы удалить ещё не перенесённый индекс.
      void moveIndexVault(sourcePath, payload.targetPath)
        .catch(error => log('ai:semantic:vault-move', error))
        .then(warmSemanticIndexForNewVault)

      return { vaultPath: payload.targetPath }
    },
    mainOnly,
  )

  handleTrustedIpc(
    'system:reload',
    () => {
      return requestLifecycleAction(() => {
        app.relaunch()
        app.quit()
      })
    },
    mainOnly,
  )

  handleTrustedIpc(
    'system:open-external',
    async (_, url: string) => {
      if (!isAllowedExternalUrl(url)) {
        throw new Error('Blocked external URL scheme')
      }
      await shell.openExternal(url.trim())
    },
    mainOnly,
  )

  handleTrustedIpc(
    'system:show-snippet-in-file-manager',
    (_, snippetId: number) => {
      if (!Number.isFinite(snippetId) || snippetId <= 0) {
        return false
      }

      const paths = getPaths(getVaultPath())
      const cache = getRuntimeCache(paths)
      const snippet = findSnippetById(cache.snippets, snippetId)

      if (!snippet) {
        return false
      }

      const snippetAbsolutePath = path.join(paths.vaultPath, snippet.filePath)
      shell.showItemInFolder(snippetAbsolutePath)

      return true
    },
    mainOnly,
  )

  handleTrustedIpc(
    'system:show-note-in-file-manager',
    (_, noteId: number) => {
      if (!Number.isFinite(noteId) || noteId <= 0) {
        return false
      }

      const notesPaths = getNotesPaths(getVaultPath())
      const cache = getNotesRuntimeCache(notesPaths)
      const note = findNoteById(cache.notes, noteId)

      if (!note) {
        return false
      }

      const noteAbsolutePath = path.join(notesPaths.notesRoot, note.filePath)
      shell.showItemInFolder(noteAbsolutePath)

      return true
    },
    mainOnly,
  )

  handleTrustedIpc(
    'system:show-http-request-in-file-manager',
    (_, requestId: number) => {
      if (!Number.isFinite(requestId) || requestId <= 0) {
        return false
      }

      const httpPaths = getHttpPaths(getVaultPath())
      const cache = getHttpRuntimeCache(httpPaths)
      const request = cache.requestById.get(requestId)

      if (!request) {
        return false
      }

      const requestAbsolutePath = path.join(
        httpPaths.httpRoot,
        request.filePath,
      )
      shell.showItemInFolder(requestAbsolutePath)

      return true
    },
    mainOnly,
  )

  handleTrustedIpc(
    'system:show-notes-folder-in-file-manager',
    (_, folderId: number) => {
      if (!Number.isFinite(folderId) || folderId <= 0) {
        return false
      }

      const notesPaths = getNotesPaths(getVaultPath())
      const cache = getNotesRuntimeCache(notesPaths)
      const folderRelativePath = getNotesFolderPathById(cache.state, folderId)

      if (!folderRelativePath) {
        return false
      }

      const folderAbsolutePath = path.join(
        notesPaths.notesRoot,
        folderRelativePath,
      )
      shell.showItemInFolder(folderAbsolutePath)

      return true
    },
    mainOnly,
  )
}
