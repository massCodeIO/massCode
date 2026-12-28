import type { GlobalPickerPlatformInfo } from '../../../shared/globalPicker'
import { describe, expect, it, vi } from 'vitest'
import { executeClipboardOrPaste } from '../paste'

vi.mock('electron', () => ({
  clipboard: {
    readText: vi.fn(async () => ''),
    writeText: vi.fn(async () => {}),
  },
  Notification: class {
    static isSupported = () => false
    show = vi.fn()
  },
  shell: { openExternal: vi.fn() },
  systemPreferences: { isTrustedAccessibilityClient: vi.fn(() => false) },
}))

vi.mock('../../i18n', () => ({
  default: {
    t: (key: string) => key,
  },
}))

const macSupportedPlatform: GlobalPickerPlatformInfo = {
  platform: 'darwin',
  sessionType: null,
  accessibilityTrusted: true,
  pasteSupported: true,
  pasteUnavailableReason: null,
  xdotoolAvailable: null,
}

const waylandPlatform: GlobalPickerPlatformInfo = {
  platform: 'linux',
  sessionType: 'wayland',
  accessibilityTrusted: null,
  pasteSupported: false,
  pasteUnavailableReason: 'wayland',
  xdotoolAvailable: null,
}

describe('executeClipboardOrPaste', () => {
  it('writes text to clipboard in copy mode without invoking paste', async () => {
    let clipboardText = 'previous'
    const runPasteCommand = vi.fn(async () => {})
    const hidePicker = vi.fn()

    const result = await executeClipboardOrPaste(
      {
        text: 'snippet body',
        mode: 'copy',
        restoreClipboard: true,
        hidePicker,
      },
      {
        readClipboardText: () => clipboardText,
        writeClipboardText: (value) => {
          clipboardText = value
        },
        runPasteCommand,
      },
    )

    expect(result).toEqual({ outcome: 'copied' })
    expect(clipboardText).toBe('snippet body')
    expect(runPasteCommand).not.toHaveBeenCalled()
    expect(hidePicker).not.toHaveBeenCalled()
  })

  it('pastes and restores previous clipboard when unchanged', async () => {
    let clipboardText = 'old clip'
    let restoreCallback: (() => void | Promise<void>) | undefined
    const hidePicker = vi.fn()
    const runPasteCommand = vi.fn(async () => {})

    const result = await executeClipboardOrPaste(
      {
        text: 'new snippet',
        mode: 'paste',
        restoreClipboard: true,
        hidePicker,
      },
      {
        detectPlatform: () => macSupportedPlatform,
        readClipboardText: () => clipboardText,
        writeClipboardText: (value) => {
          clipboardText = value
        },
        runPasteCommand,
        delay: async () => {},
        scheduleRestore: (fn) => {
          restoreCallback = fn
        },
        notifyFallback: vi.fn(),
      },
    )

    expect(result).toEqual({ outcome: 'pasted' })
    expect(hidePicker).toHaveBeenCalledTimes(1)
    expect(runPasteCommand).toHaveBeenCalledWith('darwin')
    expect(clipboardText).toBe('new snippet')

    await restoreCallback?.()
    expect(clipboardText).toBe('old clip')
  })

  it('does not overwrite clipboard on restore if external app modified it', async () => {
    let clipboardText = 'old clip'
    let restoreCallback: (() => void | Promise<void>) | undefined

    await executeClipboardOrPaste(
      {
        text: 'new snippet',
        mode: 'paste',
        restoreClipboard: true,
        hidePicker: vi.fn(),
      },
      {
        detectPlatform: () => macSupportedPlatform,
        readClipboardText: () => clipboardText,
        writeClipboardText: (value) => {
          clipboardText = value
        },
        runPasteCommand: async () => {},
        delay: async () => {},
        scheduleRestore: (fn) => {
          restoreCallback = fn
        },
        notifyFallback: vi.fn(),
      },
    )

    clipboardText = 'copied elsewhere'
    await restoreCallback?.()
    expect(clipboardText).toBe('copied elsewhere')
  })

  it('falls back to copy and notifies on unsupported platform (Wayland)', async () => {
    let clipboardText = 'old clip'
    const hidePicker = vi.fn()
    const notifyFallback = vi.fn()
    const runPasteCommand = vi.fn(async () => {})

    const result = await executeClipboardOrPaste(
      {
        text: 'prompt text',
        mode: 'paste',
        restoreClipboard: true,
        hidePicker,
      },
      {
        detectPlatform: () => waylandPlatform,
        readClipboardText: () => clipboardText,
        writeClipboardText: (value) => {
          clipboardText = value
        },
        runPasteCommand,
        notifyFallback,
      },
    )

    expect(result).toEqual({
      outcome: 'copied_fallback',
      reason: 'wayland',
    })
    expect(clipboardText).toBe('prompt text')
    expect(hidePicker).toHaveBeenCalledTimes(1)
    expect(notifyFallback).toHaveBeenCalledTimes(1)
    expect(runPasteCommand).not.toHaveBeenCalled()
  })

  it('keeps copied text and does not restore clipboard when paste command fails', async () => {
    let clipboardText = 'old clip'
    const notifyFallback = vi.fn()
    const scheduleRestore = vi.fn()

    const result = await executeClipboardOrPaste(
      {
        text: 'prompt text',
        mode: 'paste',
        restoreClipboard: true,
        hidePicker: vi.fn(),
      },
      {
        detectPlatform: () => macSupportedPlatform,
        readClipboardText: () => clipboardText,
        writeClipboardText: (value) => {
          clipboardText = value
        },
        runPasteCommand: async () => {
          throw new Error('osascript failed')
        },
        delay: async () => {},
        scheduleRestore,
        notifyFallback,
      },
    )

    expect(result).toEqual({
      outcome: 'copied_fallback',
      reason: 'paste_failed',
    })
    expect(clipboardText).toBe('prompt text')
    expect(scheduleRestore).not.toHaveBeenCalled()
    expect(notifyFallback).toHaveBeenCalledTimes(1)
  })
})
