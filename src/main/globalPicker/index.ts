import type { BrowserWindow, IpcMainInvokeEvent, WebContents } from 'electron'
import type {
  GlobalPickerExecutePayload,
  GlobalPickerExecuteResult,
  GlobalPickerNavigatePayload,
  GlobalPickerSearchPayload,
  GlobalPickerSearchResponse,
  GlobalPickerSettings,
  GlobalPickerSnippetDetail,
  GlobalPickerSnippetItem,
  GlobalPickerStatus,
  GlobalPickerUsageEntry,
} from '../../shared/globalPicker'
import path from 'node:path'
import { nativeTheme } from 'electron'
import { searchPalette } from '../ai/paletteSearch'
import { toSnippetListItem } from '../api/listItems'
import { isTrustedApiRequest } from '../api/requestIpc'
import { useStorage } from '../storage'
import { store } from '../store'
import { sanitizeGlobalPickerSettings } from '../store/module/preferences'
import { executeClipboardOrPaste } from './paste'
import {
  detectGlobalPickerPlatform,
  requestMacAccessibilityPermission,
} from './platform'
import { applyUsageTieBreak, getUsageRankScore } from './ranking'
import { createGlobalShortcutManager } from './shortcut'
import { createPickerWindowController } from './window'

const MAX_RESULTS = 40

let controller: ReturnType<typeof createPickerWindowController> | null = null
let shortcutManager: ReturnType<typeof createGlobalShortcutManager> | null = null

function readSettings(): GlobalPickerSettings {
  return sanitizeGlobalPickerSettings(store.preferences.get('globalPicker'))
}

function readUsage(): GlobalPickerUsageEntry[] {
  const raw = store.app.get('globalPicker.usage')
  return Array.isArray(raw) ? (raw as GlobalPickerUsageEntry[]) : []
}

function recordSnippetUsage(
  snippetId: number,
  contentId: number,
  query?: string,
): void {
  const now = Date.now()
  const usage = [...readUsage()]
  const id = `snippet:${snippetId}`
  const existingIndex = usage.findIndex(item => item.id === id)
  const trimmedQuery = query?.trim()

  if (existingIndex >= 0) {
    const existing = usage[existingIndex]
    usage[existingIndex] = {
      ...existing,
      openedAt: now,
      openCount: existing.openCount + 1,
      lastContentId: contentId,
      ...(trimmedQuery ? { lastQuery: trimmedQuery } : {}),
    }
  }
  else {
    usage.unshift({
      id,
      snippetId,
      openedAt: now,
      openCount: 1,
      lastContentId: contentId,
      ...(trimmedQuery ? { lastQuery: trimmedQuery } : {}),
    })
  }

  usage.sort((a, b) => b.openedAt - a.openedAt)
  store.app.set('globalPicker.usage', usage.slice(0, 100))
}

function toPickerSnippetItem(
  item: Record<string, unknown>,
  extras?: Pick<
    GlobalPickerSnippetItem,
    'score' | 'reason' | 'excerpt' | 'lastContentId' | 'isFrequent'
  >,
): GlobalPickerSnippetItem {
  const raw = item as unknown as GlobalPickerSnippetItem
  return {
    id: raw.id,
    name: raw.name,
    description: raw.description ?? null,
    folder: raw.folder ?? null,
    tags: Array.isArray(raw.tags) ? raw.tags : [],
    contents: Array.isArray(raw.contents)
      ? raw.contents.map(({ id, label, language }) => ({
          id,
          label,
          language,
        }))
      : [],
    updatedAt: raw.updatedAt ?? 0,
    ...(extras?.score !== undefined ? { score: extras.score } : {}),
    ...(extras?.reason ? { reason: extras.reason } : {}),
    ...(extras?.excerpt ? { excerpt: extras.excerpt } : {}),
    ...(extras?.lastContentId !== undefined
      ? { lastContentId: extras.lastContentId }
      : {}),
    ...(extras?.isFrequent ? { isFrequent: true } : {}),
  }
}

function getStatus(): GlobalPickerStatus {
  const settings = readSettings()
  const shortcutState = shortcutManager?.getStatus() ?? {
    registered: false,
    error: null,
  }
  return {
    settings,
    registered: shortcutState.registered,
    registrationError: shortcutState.error,
    platform: detectGlobalPickerPlatform(),
  }
}

async function handleSearch(
  payload: GlobalPickerSearchPayload,
): Promise<GlobalPickerSearchResponse> {
  const rawQuery = typeof payload?.query === 'string' ? payload.query : ''
  const query = rawQuery.trim()
  const mode = payload?.mode === 'full' ? 'full' : 'words'
  const folderId
    = typeof payload?.folderId === 'number'
      && Number.isInteger(payload.folderId)
      && payload.folderId > 0
      ? payload.folderId
      : undefined
  const now = Date.now()

  try {
    const storage = useStorage()
    const folders = storage.folders
      .getFolders()
      .map(folder => ({ id: folder.id, name: folder.name }))
      .sort((a, b) => a.name.localeCompare(b.name))
    const usageById = new Map(readUsage().map(entry => [entry.snippetId, entry]))

    if (!query) {
      const snippets = storage.snippets.getSnippets({
        isDeleted: 0,
        ...(folderId !== undefined ? { folderId } : {}),
      })

      const sorted = snippets
        .map((snippet) => {
          const usageEntry = usageById.get(snippet.id)
          return {
            snippet,
            usageEntry,
            usageScore: getUsageRankScore(usageEntry, now),
          }
        })
        .sort((a, b) => {
          if (b.usageScore !== a.usageScore)
            return b.usageScore - a.usageScore
          return b.snippet.updatedAt - a.snippet.updatedAt
        })
        .slice(0, MAX_RESULTS)
        .map(({ snippet, usageEntry }) =>
          toPickerSnippetItem(toSnippetListItem(snippet) as Record<string, unknown>, {
            ...(usageEntry !== undefined ? { isFrequent: true } : {}),
            ...(usageEntry?.lastContentId !== undefined
              ? { lastContentId: usageEntry.lastContentId }
              : {}),
          }),
        )

      return {
        items: sorted,
        strongCount: sorted.length,
        meaning: 'off',
        folders,
      }
    }

    const result = await searchPalette({
      query: query.slice(0, 500),
      types: ['snippet'],
      mode,
      ...(folderId !== undefined ? { folderId } : {}),
      limit: MAX_RESULTS,
    })

    const rawItems = result.items.map((found) => {
      const baseItem = toPickerSnippetItem(found.item, {
        score: found.score,
        reason: found.reason,
        excerpt: found.excerpt,
      })
      const usageEntry = usageById.get(baseItem.id)
      return usageEntry?.lastContentId !== undefined
        ? { ...baseItem, lastContentId: usageEntry.lastContentId }
        : baseItem
    })

    return {
      items: applyUsageTieBreak(
        rawItems,
        result.strongCount,
        usageById,
        query,
        now,
      ),
      strongCount: result.strongCount,
      meaning: result.meaning,
      folders,
    }
  }
  catch {
    return {
      items: [],
      strongCount: 0,
      meaning: 'off',
      folders: [],
    }
  }
}

function handleGetSnippet(snippetId: number): GlobalPickerSnippetDetail | null {
  if (!Number.isInteger(snippetId) || snippetId <= 0)
    return null

  try {
    const snippet = useStorage().snippets.getSnippetById(snippetId)
    if (!snippet || snippet.isDeleted)
      return null

    return {
      id: snippet.id,
      name: snippet.name,
      contents: snippet.contents.map(({ id, label, value, language }) => ({
        id,
        label,
        value,
        language,
      })),
    }
  }
  catch {
    return null
  }
}

function assertTrusted(
  event: IpcMainInvokeEvent,
  owner: WebContents,
  rendererUrl: string,
): void {
  if (!isTrustedApiRequest(event, owner, rendererUrl)) {
    throw new Error('Unauthorized IPC sender')
  }
}

function registerPickerWebContentsHandlers(
  pickerWebContents: WebContents,
  rendererUrl: string,
  getMainWindow: () => BrowserWindow | undefined,
): void {
  pickerWebContents.ipc.handle('system:global-picker:status', (event) => {
    assertTrusted(event, pickerWebContents, rendererUrl)
    return getStatus()
  })

  pickerWebContents.ipc.handle('system:global-picker:hide', async (event) => {
    assertTrusted(event, pickerWebContents, rendererUrl)
    await controller?.hide({ restoreFocus: true })
  })

  pickerWebContents.ipc.handle(
    'system:global-picker:search',
    async (event, payload: GlobalPickerSearchPayload) => {
      assertTrusted(event, pickerWebContents, rendererUrl)
      return handleSearch(payload)
    },
  )

  pickerWebContents.ipc.handle(
    'system:global-picker:get-snippet',
    (event, snippetId: number) => {
      assertTrusted(event, pickerWebContents, rendererUrl)
      return handleGetSnippet(snippetId)
    },
  )

  pickerWebContents.ipc.handle(
    'system:global-picker:execute',
    async (
      event,
      payload: GlobalPickerExecutePayload,
    ): Promise<GlobalPickerExecuteResult> => {
      assertTrusted(event, pickerWebContents, rendererUrl)
      if (!Number.isInteger(payload?.snippetId) || payload.snippetId <= 0)
        return { outcome: 'not_found' }

      let snippet
      try {
        snippet = useStorage().snippets.getSnippetById(payload.snippetId)
      }
      catch {
        return { outcome: 'not_found' }
      }
      if (!snippet || snippet.isDeleted)
        return { outcome: 'not_found' }

      const content
        = (Number.isInteger(payload.contentId)
          ? snippet.contents.find(c => c.id === payload.contentId)
          : undefined) ?? snippet.contents[0]
      if (!content)
        return { outcome: 'not_found' }

      const settings = readSettings()
      const mode
        = payload.mode === 'copy' || payload.mode === 'paste'
          ? payload.mode
          : settings.actionMode
      const query = typeof payload.query === 'string' ? payload.query : undefined
      const text = content.value ?? ''

      recordSnippetUsage(snippet.id, content.id, query)

      return executeClipboardOrPaste({
        text,
        mode,
        restoreClipboard: settings.restoreClipboard,
        hidePicker: () => controller?.hide({ restoreFocus: true }),
      })
    },
  )

  pickerWebContents.ipc.handle(
    'system:global-picker:open-in-app',
    async (event, payload: GlobalPickerNavigatePayload) => {
      assertTrusted(event, pickerWebContents, rendererUrl)
      if (!Number.isInteger(payload?.snippetId) || payload.snippetId <= 0)
        return false

      const safePayload: GlobalPickerNavigatePayload = {
        snippetId: payload.snippetId,
        ...(typeof payload.contentIndex === 'number'
          && Number.isInteger(payload.contentIndex)
          && payload.contentIndex >= 0
          ? { contentIndex: payload.contentIndex }
          : {}),
      }

      await controller?.hide({ restoreFocus: false })

      const mainWindow = getMainWindow()
      if (!mainWindow || mainWindow.isDestroyed())
        return false

      if (mainWindow.isMinimized())
        mainWindow.restore()
      mainWindow.show()
      mainWindow.focus()
      mainWindow.webContents.send('system:global-picker:navigate-snippet', safePayload)
      return true
    },
  )
}

function resolvePickerBackgroundColor(): string {
  const theme = String(store.preferences.get('appearance.theme') || 'auto')
  if (theme === 'dark')
    return '#212121'
  if (theme === 'light')
    return '#ffffff'
  return nativeTheme.shouldUseDarkColors ? '#212121' : '#ffffff'
}

export function initGlobalPicker(options: {
  getMainWindow: () => BrowserWindow | undefined
  rendererUrl: string
}): void {
  disposeGlobalPicker()

  const mainWindow = options.getMainWindow()
  if (!mainWindow || mainWindow.isDestroyed())
    return

  controller = createPickerWindowController({
    rendererUrl: options.rendererUrl,
    preloadPath: path.join(__dirname, '../preload.js'),
    getMainWindow: options.getMainWindow,
    getBackgroundColor: resolvePickerBackgroundColor,
    onWindowCreated: pickerWebContents =>
      registerPickerWebContentsHandlers(
        pickerWebContents,
        options.rendererUrl,
        options.getMainWindow,
      ),
  })

  shortcutManager = createGlobalShortcutManager({
    onTrigger: () => {
      void controller?.toggle()
    },
  })

  const owner = mainWindow.webContents

  owner.ipc.handle('system:global-picker:status', (event) => {
    assertTrusted(event, owner, options.rendererUrl)
    return getStatus()
  })

  owner.ipc.handle(
    'system:global-picker:configure',
    (event, partial: Partial<GlobalPickerSettings>) => {
      assertTrusted(event, owner, options.rendererUrl)
      const current = readSettings()
      const next = sanitizeGlobalPickerSettings({
        ...current,
        ...partial,
      })
      store.preferences.set('globalPicker', next)
      shortcutManager?.apply(next.enabled, next.shortcut)
      return getStatus()
    },
  )

  owner.ipc.handle('system:global-picker:request-accessibility', (event) => {
    assertTrusted(event, owner, options.rendererUrl)
    requestMacAccessibilityPermission()
    return getStatus()
  })

  owner.ipc.handle('system:global-picker:open', async (event) => {
    assertTrusted(event, owner, options.rendererUrl)
    await controller?.show()
    return true
  })

  const initial = readSettings()
  shortcutManager.apply(initial.enabled, initial.shortcut)
}

export function disposeGlobalPicker(): void {
  shortcutManager?.dispose()
  shortcutManager = null
  controller?.destroy()
  controller = null
}
