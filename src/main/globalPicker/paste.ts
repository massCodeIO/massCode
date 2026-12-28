import type {
  GlobalPickerActionMode,
  GlobalPickerExecuteResult,
  GlobalPickerPlatformInfo,
} from '../../shared/globalPicker'
import { execFile } from 'node:child_process'
import { clipboard, Notification } from 'electron'
import i18n from '../i18n'
import { detectGlobalPickerPlatform } from './platform'

const PASTE_FOCUS_DELAY_MS = 100
const RESTORE_CLIPBOARD_DELAY_MS = 350
const PASTE_COMMAND_TIMEOUT_MS = 2000

export interface PasteDeps {
  detectPlatform?: () => GlobalPickerPlatformInfo
  readClipboardText?: () => string | Promise<string>
  writeClipboardText?: (text: string) => void | Promise<void>
  runPasteCommand?: (platform: NodeJS.Platform) => Promise<void>
  delay?: (ms: number) => Promise<void>
  scheduleRestore?: (fn: () => void | Promise<void>, ms: number) => void
  notifyFallback?: () => void
}

function defaultDelay(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms))
}

function defaultRunPasteCommand(platform: NodeJS.Platform): Promise<void> {
  return new Promise((resolve, reject) => {
    let command: string
    let args: string[]

    if (platform === 'darwin') {
      command = 'osascript'
      args = [
        '-l',
        'JavaScript',
        '-e',
        'ObjC.import("ApplicationServices"); const down = $.CGEventCreateKeyboardEvent($(), 9, true); $.CGEventSetFlags(down, $.kCGEventFlagMaskCommand); $.CGEventPost($.kCGHIDEventTap, down); const up = $.CGEventCreateKeyboardEvent($(), 9, false); $.CGEventSetFlags(up, $.kCGEventFlagMaskCommand); $.CGEventPost($.kCGHIDEventTap, up);',
      ]
    }
    else if (platform === 'win32') {
      command = 'powershell'
      args = [
        '-NoProfile',
        '-NonInteractive',
        '-WindowStyle',
        'Hidden',
        '-Command',
        'Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait(\'^v\')',
      ]
    }
    else if (platform === 'linux') {
      command = 'xdotool'
      args = ['key', '--clearmodifiers', 'ctrl+v']
    }
    else {
      reject(new Error(`Unsupported platform: ${platform}`))
      return
    }

    execFile(
      command,
      args,
      { timeout: PASTE_COMMAND_TIMEOUT_MS },
      (error) => {
        if (error)
          reject(error)
        else
          resolve()
      },
    )
  })
}

function defaultNotifyFallback(): void {
  if (!Notification.isSupported())
    return

  new Notification({
    title: 'massCode',
    body: i18n.t('messages:globalPicker.copiedFallback'),
  }).show()
}

export async function executeClipboardOrPaste(
  input: {
    text: string
    mode: GlobalPickerActionMode
    restoreClipboard: boolean
    hidePicker: () => Promise<void> | void
  },
  deps: PasteDeps = {},
): Promise<GlobalPickerExecuteResult> {
  const readClipboardText = deps.readClipboardText ?? (() => clipboard.readText())
  const writeClipboardText
    = deps.writeClipboardText ?? ((text: string) => clipboard.writeText(text))
  const runPasteCommand = deps.runPasteCommand ?? defaultRunPasteCommand
  const delay = deps.delay ?? defaultDelay
  const scheduleRestore
    = deps.scheduleRestore ?? ((fn: () => void, ms: number) => setTimeout(fn, ms))
  const notifyFallback = deps.notifyFallback ?? defaultNotifyFallback

  if (input.mode === 'copy') {
    await writeClipboardText(input.text)
    return { outcome: 'copied' }
  }

  const platformInfo = (deps.detectPlatform ?? detectGlobalPickerPlatform)()
  if (!platformInfo.pasteSupported) {
    await writeClipboardText(input.text)
    await input.hidePicker()
    notifyFallback()
    return {
      outcome: 'copied_fallback',
      reason: platformInfo.pasteUnavailableReason ?? 'unsupported_os',
    }
  }

  const previousText = input.restoreClipboard ? await readClipboardText() : null
  await writeClipboardText(input.text)
  await input.hidePicker()
  await delay(PASTE_FOCUS_DELAY_MS)

  try {
    await runPasteCommand(platformInfo.platform)
  }
  catch {
    // Текст уже в буфере обмена; при сбое не восстанавливаем старый буфер,
    // чтобы пользователь мог вставить фрагмент вручную.
    notifyFallback()
    return {
      outcome: 'copied_fallback',
      reason: 'paste_failed',
    }
  }

  if (input.restoreClipboard && previousText !== null) {
    scheduleRestore(async () => {
      try {
        if ((await readClipboardText()) === input.text) {
          await writeClipboardText(previousText)
        }
      }
      catch {
        // Ignore clipboard restore failures after paste has already succeeded.
      }
    }, RESTORE_CLIPBOARD_DELAY_MS)
  }

  return { outcome: 'pasted' }
}
