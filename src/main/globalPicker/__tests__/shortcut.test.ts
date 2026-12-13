import { describe, expect, it, vi } from 'vitest'
import { normalizeGlobalPickerShortcut } from '../../../shared/globalPicker'
import { createGlobalShortcutManager } from '../shortcut'

vi.mock('electron', () => ({
  globalShortcut: {
    register: vi.fn(),
    unregister: vi.fn(),
  },
}))

describe('normalizeGlobalPickerShortcut', () => {
  it('normalizes valid accelerator variants', () => {
    expect(normalizeGlobalPickerShortcut('alt + shift + space')).toBe(
      'Alt+Shift+Space',
    )
    expect(normalizeGlobalPickerShortcut('cmdorctrl+shift+k')).toBe(
      'CommandOrControl+Shift+K',
    )
    expect(normalizeGlobalPickerShortcut('Ctrl+Option+P')).toBe('Control+Alt+P')
  })

  it('rejects shortcuts without modifiers or without main key', () => {
    expect(normalizeGlobalPickerShortcut('Space')).toBe('')
    expect(normalizeGlobalPickerShortcut('Alt+Shift')).toBe('')
    expect(normalizeGlobalPickerShortcut('')).toBe('')
  })
})

describe('createGlobalShortcutManager', () => {
  it('registers, re-registers and unregisters shortcut cleanly', () => {
    const register = vi.fn(() => true)
    const unregister = vi.fn()
    const onTrigger = vi.fn()

    const manager = createGlobalShortcutManager({
      onTrigger,
      globalShortcutApi: { register, unregister },
    })

    const first = manager.apply(true, 'alt+shift+space')
    expect(first).toEqual({
      registered: true,
      error: null,
      shortcut: 'Alt+Shift+Space',
    })
    expect(register).toHaveBeenCalledWith('Alt+Shift+Space', onTrigger)

    const second = manager.apply(true, 'Control+Shift+K')
    expect(unregister).toHaveBeenCalledWith('Alt+Shift+Space')
    expect(second.registered).toBe(true)

    manager.dispose()
    expect(unregister).toHaveBeenCalledWith('Control+Shift+K')
    expect(manager.getStatus()).toEqual({ registered: false, error: null })
  })

  it('reports conflict when OS registration returns false', () => {
    const manager = createGlobalShortcutManager({
      onTrigger: vi.fn(),
      globalShortcutApi: {
        register: vi.fn(() => false),
        unregister: vi.fn(),
      },
    })

    const res = manager.apply(true, 'Alt+Shift+Space')
    expect(res).toEqual({
      registered: false,
      error: 'conflict',
      shortcut: 'Alt+Shift+Space',
    })
  })

  it('does not register when disabled', () => {
    const register = vi.fn(() => true)
    const manager = createGlobalShortcutManager({
      onTrigger: vi.fn(),
      globalShortcutApi: {
        register,
        unregister: vi.fn(),
      },
    })

    const res = manager.apply(false, 'Alt+Shift+Space')
    expect(res.registered).toBe(false)
    expect(res.error).toBeNull()
    expect(register).not.toHaveBeenCalled()
  })
})
