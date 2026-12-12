import { globalShortcut } from 'electron'
import { normalizeGlobalPickerShortcut } from '../../shared/globalPicker'

export interface GlobalShortcutApi {
  register: (accelerator: string, callback: () => void) => boolean
  unregister: (accelerator: string) => void
}

export interface ShortcutApplyResult {
  registered: boolean
  error: string | null
  shortcut: string
}

export interface GlobalShortcutManager {
  apply: (enabled: boolean, rawShortcut: string) => ShortcutApplyResult
  getStatus: () => { registered: boolean, error: string | null }
  dispose: () => void
}

export function createGlobalShortcutManager(options: {
  onTrigger: () => void
  globalShortcutApi?: GlobalShortcutApi
}): GlobalShortcutManager {
  const api = options.globalShortcutApi ?? globalShortcut
  let currentAccelerator: string | null = null
  let registered = false
  let error: string | null = null

  function unregisterCurrent() {
    if (currentAccelerator) {
      try {
        api.unregister(currentAccelerator)
      }
      catch {
        // Игнорируем ошибку снятия, если приложение уже завершается или ускоритель не зарегистрирован.
      }
      currentAccelerator = null
    }
    registered = false
  }

  function apply(enabled: boolean, rawShortcut: string): ShortcutApplyResult {
    unregisterCurrent()
    error = null

    const normalized = normalizeGlobalPickerShortcut(rawShortcut)
    if (!enabled) {
      return {
        registered: false,
        error: null,
        shortcut: normalized || rawShortcut,
      }
    }

    if (!normalized) {
      error = 'invalid'
      return {
        registered: false,
        error,
        shortcut: rawShortcut,
      }
    }

    try {
      const ok = api.register(normalized, options.onTrigger)
      if (!ok) {
        error = 'conflict'
        return {
          registered: false,
          error,
          shortcut: normalized,
        }
      }

      currentAccelerator = normalized
      registered = true
      return {
        registered: true,
        error: null,
        shortcut: normalized,
      }
    }
    catch {
      error = 'conflict'
      return {
        registered: false,
        error,
        shortcut: normalized,
      }
    }
  }

  function getStatus() {
    return { registered, error }
  }

  function dispose() {
    unregisterCurrent()
    error = null
  }

  return {
    apply,
    getStatus,
    dispose,
  }
}
