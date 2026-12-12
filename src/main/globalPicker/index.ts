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
import { createGlobalShortcutManager } from './shortcut'
import { createPickerWindowController } from './window'

const MAX_RESULTS = 40
const DAY_MS = 24 * 60 * 60 * 1000

let controller: ReturnType<typeof createPickerWindowController> | null = null
let shortcutManager: ReturnType<typeof createGlobalShortcutManager> | null = null

function readSettings(): GlobalPickerSettings {
  return sanitizeGlobalPickerSettings(store.preferences.get('globalPicker'))
}

function readUsage(): GlobalPickerUsageEntry[] {
  const raw = store.app.get('globalPicker.usage')
  return Array.isArray(raw) ? (raw as GlobalPickerUsageEntry[]) : []
}

function recordSnippetUsage(snippetId: number, query?: string): void {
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
      ...(trimmedQuery ? { lastQuery: trimmedQuery } : {}),
    }
  }
  else {
    usage.unshift({
      id,
      snippetId,
      openedAt: now,
      openCount: 1,
      ...(trimmedQuery ? { lastQuery: trimmedQuery } : {}),
    })
  }

  usage.sort((a, b) => b.openedAt - a.openedAt)
  store.app.set('globalPicker.usage', usage.slice(0, 100))
}

function getUsageRankScore(
  entry: GlobalPickerUsageEntry | undefined,
  now: number,
): number {
  if (!entry)
    return 0
  const ageDays = Math.max(0, (now - entry.openedAt) / DAY_MS)
  const recencyScore = Math.max(0, 1200 - ageDays * 120)
  const frequencyScore = Math.min(1800, Math.log2(entry.openCount + 1) * 450)
  return recencyScore + frequencyScore
}

function toPickerSnippetItem(
  item: Record<string, unknown>,
  extras?: Pick<GlobalPickerSnippetItem, 'score' | 'reason' | 'excerpt'>,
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
  const storage = useStorage()
  const folders = storage.folders
    .getFolders()
    .map(folder => ({ id: folder.id, name: folder.name }))
    .sort((a, b) => a.name.localeCompare(b.name))

  const query = payload.query.trim()
  const folderId = payload.folderId

  if (!query) {
    const now = Date.now()
    const usageById = new Map(readUsage().map(entry => [entry.snippetId, entry]))
    const snippets = storage.snippets.getSnippets({
      isDeleted: 0,
      ...(folderId !== undefined ? { folderId } : {}),
    })

    const sorted = snippets
      .map(snippet => ({
        snippet,
        usageScore: getUsageRankScore(usageById.get(snippet.id), now),
      }))
      .sort((a, b) => {
        if (b.usageScore !== a.usageScore)
          return b.usageScore - a.usageScore
        return b.snippet.updatedAt - a.snippet.updatedAt
      })
      .slice(0, MAX_RESULTS)
      .map(({ snippet }) =>
        toPickerSnippetItem(toSnippetListItem(snippet) as Record<string, unknown>),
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
    mode: payload.mode,
    ...(folderId !== undefined ? { folderId } : {}),
    limit: MAX_RESULTS,
  })

  return {
    items: result.items.map(found =>
      toPickerSnippetItem(found.item, {
        score: found.score,
        reason: found.reason,
        excerpt: found.excerpt,
      }),
    ),
    strongCount: result.strongCount,
    meaning: result.meaning,
    folders,
  }
}

function handleGetSnippet(snippetId: number): GlobalPickerSnippetDetail | null {
  if (!Number.isInteger(snippetId) || snippetId <= 0)
    return null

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
      const snippet = useStorage().snippets.getSnippetById(payload.snippetId)
      if (!snippet || snippet.isDeleted)
        return { outcome: 'not_found' }

      const content
        = snippet.contents.find(c => c.id === payload.contentId)
          ?? snippet.contents[0]
      if (!content)
        return { outcome: 'not_found' }

      const settings = readSettings()
      const mode = payload.mode ?? settings.actionMode
      const text = content.value ?? ''

      recordSnippetUsage(snippet.id, payload.query)

      return executeClipboardOrPaste({
        text,
        mode,
        restoreClipboard: settings.restoreClipboard,
        hidePicker: () => {
          controller?.hide({ restoreFocus: true })
        },
      })
    },
  )

  pickerWebContents.ipc.handle(
    'system:global-picker:open-in-app',
    async (event, payload: GlobalPickerNavigatePayload) => {
      assertTrusted(event, pickerWebContents, rendererUrl)
      await controller?.hide({ restoreFocus: false })

      const mainWindow = getMainWindow()
      if (!mainWindow || mainWindow.isDestroyed())
        return false

      if (mainWindow.isMinimized())
        mainWindow.restore()
      mainWindow.show()
      mainWindow.focus()
      mainWindow.webContents.send('system:global-picker:navigate-snippet', payload)
      return true
    },
  )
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
