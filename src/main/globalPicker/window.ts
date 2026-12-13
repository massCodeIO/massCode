import type { Rectangle, WebContents } from 'electron'
import { execFile } from 'node:child_process'
import process from 'node:process'
import { app, BrowserWindow, nativeTheme, screen } from 'electron'
import { mainWindowWebPreferences } from '../windowSecurity'

export const PICKER_WIDTH = 680
export const PICKER_HEIGHT = 440

const BLUR_GRACE_MS = 150
const JXA_TIMEOUT_MS = 1000

function runJxa(script: string): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      'osascript',
      ['-l', 'JavaScript', '-e', script],
      { timeout: JXA_TIMEOUT_MS },
      (error, stdout) => {
        if (error)
          reject(error)
        else
          resolve(stdout.trim())
      },
    )
  })
}

async function captureFrontmostAppPid(): Promise<number | null> {
  if (process.platform !== 'darwin')
    return null

  try {
    const out = await runJxa(
      'ObjC.import("AppKit"); const app = $.NSWorkspace.sharedWorkspace.frontmostApplication; app ? String(app.processIdentifier) : "";',
    )
    const pid = Number(out)
    if (Number.isInteger(pid) && pid > 0 && pid !== process.pid)
      return pid
  }
  catch {
    // Игнорируем ошибку запроса активного приложения.
  }

  return null
}

async function activateAppByPid(pid: number): Promise<boolean> {
  if (process.platform !== 'darwin' || !Number.isInteger(pid) || pid <= 0)
    return false

  try {
    const out = await runJxa(
      `ObjC.import("AppKit"); const app = $.NSRunningApplication.runningApplicationWithProcessIdentifier(${pid}); app ? String(app.activateWithOptions($.NSApplicationActivateIgnoringOtherApps)) : "false";`,
    )
    return out === 'true'
  }
  catch {
    return false
  }
}

/**
 * Рассчитывает координаты окна пикера в верхней трети активного дисплея с clamp по workArea.
 */
export function computePickerWindowBounds(
  workArea: Rectangle,
  width = PICKER_WIDTH,
  height = PICKER_HEIGHT,
): Rectangle {
  const clampedWidth = Math.min(width, Math.max(320, workArea.width))
  const clampedHeight = Math.min(height, Math.max(240, workArea.height))

  const rawX = workArea.x + Math.round((workArea.width - clampedWidth) / 2)
  const rawY = workArea.y + Math.round(workArea.height * 0.2)

  const maxX = workArea.x + Math.max(0, workArea.width - clampedWidth)
  const maxY = workArea.y + Math.max(0, workArea.height - clampedHeight)

  return {
    x: Math.min(Math.max(rawX, workArea.x), maxX),
    y: Math.min(Math.max(rawY, workArea.y), maxY),
    width: clampedWidth,
    height: clampedHeight,
  }
}

export interface PickerWindowController {
  show: () => Promise<void>
  hide: (options?: { restoreFocus?: boolean }) => Promise<void>
  toggle: () => Promise<void>
  destroy: () => void
  isVisible: () => boolean
  getWebContents: () => WebContents | null
}

interface PickerWindowControllerOptions {
  rendererUrl: string
  preloadPath: string
  getMainWindow: () => BrowserWindow | undefined
  getBackgroundColor?: () => string
  onWindowCreated: (webContents: WebContents) => void
}

export function createPickerWindowController(
  options: PickerWindowControllerOptions,
): PickerWindowController {
  let pickerWindow: BrowserWindow | null = null
  let readyPromise: Promise<void> | null = null
  let lastShownAt = 0
  let showGeneration = 0
  let mainWindowWasVisible = false
  let previousFrontmostPid: number | null = null
  let isHidingProgrammatically = false

  function resolveBackgroundColor(): string {
    if (options.getBackgroundColor)
      return options.getBackgroundColor()
    return nativeTheme.shouldUseDarkColors ? '#212121' : '#ffffff'
  }

  function ensureWindow(): BrowserWindow {
    if (pickerWindow && !pickerWindow.isDestroyed())
      return pickerWindow

    const cursorPoint = screen.getCursorScreenPoint()
    const display = screen.getDisplayNearestPoint(cursorPoint)
    const initialBounds = computePickerWindowBounds(display.workArea)

    const win = new BrowserWindow({
      ...initialBounds,
      frame: false,
      resizable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      show: false,
      backgroundColor: resolveBackgroundColor(),
      webPreferences: {
        ...mainWindowWebPreferences,
        preload: options.preloadPath,
      },
    })

    win.setAlwaysOnTop(true, 'floating')
    if (process.platform === 'darwin') {
      win.setVisibleOnAllWorkspaces(true, {
        visibleOnFullScreen: true,
        skipTransformProcessType: true,
      })
    }

    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    win.webContents.on('will-navigate', event => event.preventDefault())

    options.onWindowCreated(win.webContents)

    const targetUrl = new URL(options.rendererUrl)
    targetUrl.hash = '/global-picker'

    readyPromise = new Promise<void>((resolve) => {
      const finishReady = () => {
        readyPromise = null
        resolve()
      }
      win.once('ready-to-show', finishReady)
      win.once('closed', finishReady)
    })
    void win.loadURL(targetUrl.toString())

    win.on('blur', () => {
      if (isHidingProgrammatically)
        return
      if (Date.now() - lastShownAt < BLUR_GRACE_MS)
        return
      if (win.isVisible())
        void hide({ restoreFocus: false })
    })

    win.on('closed', () => {
      pickerWindow = null
      readyPromise = null
    })

    pickerWindow = win
    return win
  }

  async function show(): Promise<void> {
    const generation = ++showGeneration
    const wasAlreadyReady = Boolean(
      pickerWindow && !pickerWindow.isDestroyed() && !readyPromise,
    )

    if (process.platform === 'darwin') {
      previousFrontmostPid = await captureFrontmostAppPid()
      if (generation !== showGeneration)
        return
    }

    const win = ensureWindow()
    if (readyPromise) {
      await readyPromise
      if (generation !== showGeneration)
        return
    }

    if (win.isDestroyed())
      return

    const mainWindow = options.getMainWindow()
    mainWindowWasVisible = Boolean(
      mainWindow
      && !mainWindow.isDestroyed()
      && mainWindow.isVisible()
      && !mainWindow.isMinimized(),
    )

    const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
    const bounds = computePickerWindowBounds(display.workArea)
    win.setBounds(bounds)
    win.setBackgroundColor(resolveBackgroundColor())

    lastShownAt = Date.now()
    win.show()
    win.moveTop()
    win.focus()
    if (process.platform === 'darwin' && !mainWindowWasVisible) {
      app.focus({ steal: true })
    }
    if (wasAlreadyReady) {
      win.webContents.send('system:global-picker:shown')
    }
  }

  async function hide(hideOptions: { restoreFocus?: boolean } = {}): Promise<void> {
    showGeneration += 1
    const { restoreFocus = true } = hideOptions
    if (!pickerWindow || pickerWindow.isDestroyed())
      return

    isHidingProgrammatically = true
    try {
      if (restoreFocus && process.platform === 'darwin') {
        const pid = previousFrontmostPid
        previousFrontmostPid = null

        if (pid !== null) {
          // Сначала активируем целевое приложение, затем скрываем пикер —
          // иначе macOS на кадр отдаёт фокус основному окну massCode.
          await activateAppByPid(pid)
          if (pickerWindow && !pickerWindow.isDestroyed() && pickerWindow.isVisible()) {
            pickerWindow.hide()
          }
          return
        }

        if (pickerWindow.isVisible()) {
          pickerWindow.hide()
        }

        if (!mainWindowWasVisible) {
          // Если основное окно скрыто и предыдущий PID не определён, app.hide()
          // возвращает фокус предыдущему активному приложению ОС.
          app.hide()
        }
        return
      }

      if (pickerWindow.isVisible()) {
        pickerWindow.hide()
      }
    }
    finally {
      isHidingProgrammatically = false
    }
  }

  async function toggle(): Promise<void> {
    if (
      pickerWindow
      && !pickerWindow.isDestroyed()
      && pickerWindow.isVisible()
      && pickerWindow.isFocused()
    ) {
      await hide({ restoreFocus: true })
      return
    }
    await show()
  }

  function destroy(): void {
    if (pickerWindow && !pickerWindow.isDestroyed()) {
      pickerWindow.destroy()
    }
    pickerWindow = null
    readyPromise = null
  }

  function isVisible(): boolean {
    return Boolean(
      pickerWindow && !pickerWindow.isDestroyed() && pickerWindow.isVisible(),
    )
  }

  function getWebContents(): WebContents | null {
    if (!pickerWindow || pickerWindow.isDestroyed())
      return null
    return pickerWindow.webContents
  }

  return {
    show,
    hide,
    toggle,
    destroy,
    isVisible,
    getWebContents,
  }
}
