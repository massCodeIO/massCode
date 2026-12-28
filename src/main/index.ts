import type { Event as ElectronEvent } from 'electron'
/* eslint-disable node/prefer-global/process */
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import {
  app,
  BrowserWindow,
  Menu,
  powerMonitor,
  protocol,
  screen,
  session,
} from 'electron'
import { registerAiHandlers } from './ai/ipc'
import { stopBuiltinModel } from './ai/semantic/builtin'
import { warmSemanticIndex } from './ai/semantic/vectorIndex'
import { initApi } from './api'
import { registerApiRequestHandler } from './api/requestIpc'
import { resolveApiSessionToken } from './api/sessionAuth'
import {
  benchmarkEnabled,
  recordBenchmark,
  registerBenchmark,
} from './benchmark'
import { cleanupDockBadge, refreshDockBadge } from './dockBadge'
import { resolveFolderIconResponse } from './folderIcons'
import { disposeGlobalPicker, initGlobalPicker } from './globalPicker'
import { handleOAuth2DeepLink } from './http/runtime/oauth2'
import { registerIPC } from './ipc'
import { registerHttpConsoleHandlers } from './ipc/handlers/httpConsole'
import { registerHttpCookieHandlers } from './ipc/handlers/httpCookies'
import { registerHttpScriptHandlers } from './ipc/handlers/httpScripts'
import { registerHttpTerminalHandlers } from './ipc/handlers/httpTerminal'
import { startThemeWatcher, stopThemeWatcher } from './ipc/handlers/theme'
import {
  normalizeRendererUrl,
  setTrustedIpcContext,
} from './ipc/trustedSender'
import { validateStoredLicense } from './license'
import { configureLifecycle, requestLifecycleAction } from './lifecycle'
import { createMainMenu } from './menu/main'
import { isQuitting, setQuitting } from './quitState'
import {
  prepareMarkdownWatcher,
  startMarkdownWatcher,
  stopMarkdownWatcher,
} from './storage'
import {
  getNotesPaths,
  resolveNotesAsset,
} from './storage/providers/markdown/notes/runtime'
import { getVaultPath } from './storage/providers/markdown/runtime/paths'
import { flushPendingStateWrites } from './storage/providers/markdown/runtime/shared/stateWriter'
import { store } from './store'
import { startTasksCleanupScheduler, stopTasksCleanupScheduler } from './tasks'
import { checkForUpdates } from './updates'
import { log } from './utils'
import { resolveWindowBackgroundColor } from './windowBackground'
import { DEFAULT_WINDOW_BOUNDS, normalizeWindowBounds } from './windowBounds'
import { mainWindowWebPreferences } from './windowSecurity'

process.env.ELECTRON_DISABLE_SECURITY_WARNINGS = 'true'

// Отладка renderer через Chrome DevTools Protocol (только по явному env).
if (process.env.MASSCODE_REMOTE_DEBUG_PORT) {
  app.commandLine.appendSwitch(
    'remote-debugging-port',
    process.env.MASSCODE_REMOTE_DEBUG_PORT,
  )
}

const isDev = process.env.NODE_ENV === 'development'
const gotTheLock = app.requestSingleInstanceLock()
const WINDOW_BOUNDS_SAVE_DELAY = 250

let mainWindow: BrowserWindow
let saveWindowBoundsTimer: ReturnType<typeof setTimeout> | null = null

function saveWindowBounds() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return
  }

  store.app.set('window.bounds', mainWindow.getBounds())
}

function scheduleWindowBoundsSave() {
  if (saveWindowBoundsTimer) {
    clearTimeout(saveWindowBoundsTimer)
  }

  saveWindowBoundsTimer = setTimeout(() => {
    saveWindowBoundsTimer = null
    saveWindowBounds()
  }, WINDOW_BOUNDS_SAVE_DELAY)
}

function flushWindowBoundsSave() {
  if (saveWindowBoundsTimer) {
    clearTimeout(saveWindowBoundsTimer)
    saveWindowBoundsTimer = null
  }

  saveWindowBounds()
}

function flushPendingVaultStateSafely(context: string): void {
  try {
    flushPendingStateWrites()
  }
  catch (error) {
    log(`Error flushing pending state writes on ${context}`, error)
  }
}

export function handleMainWindowClose(
  event: ElectronEvent,
  window = mainWindow,
): void {
  if (!isQuitting()) {
    event.preventDefault()

    if (process.platform === 'darwin') {
      flushPendingVaultStateSafely('window-hide')
      flushWindowBoundsSave()
      window.hide()
    }
    else {
      app.quit()
    }
    return
  }

  flushWindowBoundsSave()
  window.destroy()
}

export function prepareQuit(): boolean {
  try {
    stopMarkdownWatcher()
  }
  catch (error) {
    setQuitting(false)
    log('Error stopping markdown watcher before quit', error)
    return false
  }

  flushWindowBoundsSave()
  stopThemeWatcher()
  stopTasksCleanupScheduler()
  cleanupDockBadge()
  disposeGlobalPicker()
  stopBuiltinModel()
  return true
}

configureLifecycle(() => mainWindow, prepareQuit)

export function handleBeforeQuit(event: ElectronEvent): void {
  if (isQuitting())
    return
  event.preventDefault()
  void requestLifecycleAction()
}

export function handleProcessSignal(window = mainWindow): void {
  if (isQuitting()) {
    app.exit(0)
    return
  }
  setQuitting(true)
  flushPendingVaultStateSafely('process-signal')
  try {
    prepareQuit()
  }
  catch {}
  if (window && !window.isDestroyed()) {
    window.destroy()
  }
  app.exit(0)
}

if (!benchmarkEnabled && process.defaultApp) {
  if (process.argv.length >= 2) {
    app.setAsDefaultProtocolClient('masscode', process.execPath, [
      path.resolve(process.argv[1]),
    ])
  }
}
else if (!benchmarkEnabled) {
  app.setAsDefaultProtocolClient('masscode')
}

function createWindow(sessionToken: string) {
  const bounds = normalizeWindowBounds(
    store.app.get('window.bounds'),
    screen.getAllDisplays(),
  )

  mainWindow = new BrowserWindow({
    ...DEFAULT_WINDOW_BOUNDS,
    ...bounds,
    titleBarStyle: process.platform === 'darwin' ? 'hidden' : 'default',
    backgroundColor: resolveWindowBackgroundColor(),
    webPreferences: {
      ...mainWindowWebPreferences,
      preload: path.join(__dirname, 'preload.js'),
    },
  })

  Menu.setApplicationMenu(createMainMenu())

  const rendererUrl = isDev
    ? `http://localhost:${process.env.DEV_PORT || 5177}`
    : pathToFileURL(
        path.join(__dirname, '../../build/renderer/index.html'),
      ).toString()

  setTrustedIpcContext({
    getMainWebContents: () =>
      mainWindow && !mainWindow.isDestroyed() ? mainWindow.webContents : null,
    rendererUrl,
  })

  const expectedRendererUrl = normalizeRendererUrl(rendererUrl)
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (
      !expectedRendererUrl
      || normalizeRendererUrl(url) !== expectedRendererUrl
    ) {
      event.preventDefault()
    }
  })

  registerAiHandlers(mainWindow.webContents, rendererUrl)
  registerBenchmark(mainWindow.webContents, rendererUrl)
  registerHttpCookieHandlers(mainWindow.webContents, rendererUrl)
  registerHttpScriptHandlers(mainWindow.webContents, rendererUrl)
  registerHttpTerminalHandlers(mainWindow.webContents, rendererUrl)
  registerHttpConsoleHandlers(mainWindow.webContents, rendererUrl)
  registerApiRequestHandler(
    mainWindow.webContents,
    rendererUrl,
    sessionToken,
    store.preferences.get('api.port') as number,
    benchmarkEnabled ? recordBenchmark : undefined,
  )
  initGlobalPicker({
    getMainWindow: () => mainWindow,
    rendererUrl,
  })

  if (isDev) {
    mainWindow.webContents.on('devtools-opened', () => {
      store.app.set('window.devToolsOpen', true)
    })
    mainWindow.webContents.on('devtools-closed', () => {
      if (!isQuitting() && !mainWindow.isDestroyed()) {
        store.app.set('window.devToolsOpen', false)
      }
    })

    mainWindow.loadURL(rendererUrl)
    if (store.app.get('window.devToolsOpen')) {
      mainWindow.webContents.openDevTools()
    }
  }
  else {
    mainWindow.loadFile(
      path.join(__dirname, '../../build/renderer/index.html'),
    )
  }

  mainWindow.on('move', scheduleWindowBoundsSave)
  mainWindow.on('resize', scheduleWindowBoundsSave)

  mainWindow.on('close', handleMainWindowClose)
}

if (!gotTheLock) {
  app.quit()
}
else {
  app.on('web-contents-created', (_, contents) => {
    contents.on('will-attach-webview', event => event.preventDefault())
    contents.setWindowOpenHandler(() => ({ action: 'deny' }))
  })

  app.whenReady().then(async () => {
    session.defaultSession.setPermissionRequestHandler(
      (_, permission, callback) => {
        callback(
          permission === 'clipboard-read'
          || permission === 'clipboard-sanitized-write',
        )
      },
    )
    session.defaultSession.setPermissionCheckHandler((_, permission) => {
      return (
        permission === 'clipboard-read'
        || permission === 'clipboard-sanitized-write'
      )
    })

    const apiSessionToken = resolveApiSessionToken(
      isDev && !app.isPackaged,
      process.env.MASSCODE_API_TOKEN,
    )

    protocol.handle('masscode', async (request) => {
      let url: URL
      try {
        url = new URL(request.url)
      }
      catch {
        return new Response('Bad Request', { status: 400 })
      }

      if (url.hostname === 'notes-asset') {
        const paths = getNotesPaths(getVaultPath())
        return resolveNotesAsset(url.pathname.replace(/^\//, ''), paths)
      }

      if (url.hostname === 'folder-icon') {
        const [, spaceId, folderId, ...rest] = url.pathname.split('/')
        if (rest.length === 0)
          return resolveFolderIconResponse(spaceId, folderId)
      }

      return new Response('Not found', { status: 404 })
    })

    try {
      startTasksCleanupScheduler()
    }
    catch (error) {
      log('Error starting tasks cleanup scheduler', error)
    }

    try {
      registerIPC()
    }
    catch (error) {
      log('Error registering IPC', error)
    }

    try {
      prepareMarkdownWatcher()
    }
    catch (error) {
      log('Error preparing markdown watcher', error)
    }

    try {
      validateStoredLicense()
    }
    catch (error) {
      log('Error validating stored license', error)
    }

    try {
      createWindow(apiSessionToken)
    }
    catch (error) {
      log('Error creating window', error)
    }

    // Прогрев индекса откладывается, чтобы не отнимать CPU у первичного скана vault и старта окна.
    setTimeout(() => {
      try {
        warmSemanticIndex()
      }
      catch (error) {
        log('Error warming semantic index', error)
      }
    }, 15_000)

    // Первичный скан vault уходит из критического пути старта: окно
    // появляется сразу, а скан (уже без блокирующих чтений облачных
    // плейсхолдеров) выполняется следом. Ранние API/IPC-запросы renderer
    // безопасны: они лениво триггерят тот же скан через getRuntimeCache.
    setImmediate(() => {
      try {
        startMarkdownWatcher()
        refreshDockBadge()
      }
      catch (error) {
        log('Error starting markdown watcher', error)
      }
    })

    try {
      startThemeWatcher()
    }
    catch (error) {
      log('Error starting theme watcher', error)
    }

    powerMonitor.on('suspend', () => {
      flushPendingVaultStateSafely('power-suspend')
    })

    try {
      await initApi(apiSessionToken)
    }
    catch (error) {
      log('Error initializing API', error)
    }

    try {
      if (!benchmarkEnabled)
        checkForUpdates()
    }
    catch (error) {
      log('Error checking for updates', error)
    }
  })

  app.on('activate', () => {
    mainWindow.show()
  })

  app.on('before-quit', handleBeforeQuit)

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin')
      app.quit()
  })

  app.on('second-instance', (_, argv) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.isMinimized() ? mainWindow.restore() : mainWindow.focus()
    }

    if (process.platform !== 'darwin') {
      const url = argv.find(i => i.startsWith('masscode://'))
      if (!url)
        return
      if (handleOAuth2DeepLink(url))
        return
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('system:deep-link', url)
      }
    }
  })

  app.on('open-url', (event, url) => {
    event.preventDefault()
    if (!url || !url.startsWith('masscode://'))
      return
    if (handleOAuth2DeepLink(url)) {
      if (mainWindow && !mainWindow.isDestroyed()) {
        if (mainWindow.isMinimized())
          mainWindow.restore()
        mainWindow.focus()
      }
      return
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('system:deep-link', url)
    }
  })

  process.on('SIGINT', () => handleProcessSignal())
  process.on('SIGTERM', () => handleProcessSignal())

  process.on('uncaughtException', (err) => {
    BrowserWindow.getFocusedWindow()?.webContents.send('system:error', {
      source: 'main',
      message: err.message,
      stack: err.stack,
    })
  })

  process.on('unhandledRejection', (reason) => {
    const err = reason instanceof Error ? reason : new Error(String(reason))
    BrowserWindow.getFocusedWindow()?.webContents.send('system:error', {
      source: 'main',
      message: err.message,
      stack: err.stack,
    })
  })
}
