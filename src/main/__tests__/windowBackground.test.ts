import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  resolveWindowBackgroundColor,
  WINDOW_BACKGROUND_DARK,
  WINDOW_BACKGROUND_LIGHT,
} from '../windowBackground'

const mockState = vi.hoisted(() => ({
  shouldUseDarkColors: false,
  preferencesGet: vi.fn(),
}))

vi.mock('electron', () => ({
  nativeTheme: {
    get shouldUseDarkColors() {
      return mockState.shouldUseDarkColors
    },
  },
}))

vi.mock('../store', () => ({
  store: {
    preferences: {
      get: mockState.preferencesGet,
    },
  },
}))

describe('resolveWindowBackgroundColor', () => {
  let themesDir: string

  beforeEach(() => {
    vi.clearAllMocks()
    mockState.shouldUseDarkColors = false
    mockState.preferencesGet.mockReturnValue('auto')
    themesDir = mkdtempSync(path.join(tmpdir(), 'masscode-bg-themes-'))
  })

  afterEach(() => {
    rmSync(themesDir, { recursive: true, force: true })
  })

  it('returns dark background when theme is dark regardless of OS theme', () => {
    mockState.preferencesGet.mockReturnValue('dark')
    mockState.shouldUseDarkColors = false

    expect(resolveWindowBackgroundColor()).toBe(WINDOW_BACKGROUND_DARK)
    expect(mockState.preferencesGet).toHaveBeenCalledWith('appearance.theme')
  })

  it('returns light background when theme is light regardless of OS theme', () => {
    mockState.preferencesGet.mockReturnValue('light')
    mockState.shouldUseDarkColors = true

    expect(resolveWindowBackgroundColor()).toBe(WINDOW_BACKGROUND_LIGHT)
  })

  it('returns dark background when theme is auto and OS uses dark colors', () => {
    mockState.preferencesGet.mockReturnValue('auto')
    mockState.shouldUseDarkColors = true

    expect(resolveWindowBackgroundColor()).toBe(WINDOW_BACKGROUND_DARK)
  })

  it('returns light background when theme is auto and OS uses light colors', () => {
    mockState.preferencesGet.mockReturnValue('auto')
    mockState.shouldUseDarkColors = false

    expect(resolveWindowBackgroundColor()).toBe(WINDOW_BACKGROUND_LIGHT)
  })

  it('falls back to auto when preference is empty or undefined', () => {
    mockState.preferencesGet.mockReturnValueOnce(undefined)
    mockState.shouldUseDarkColors = true
    expect(resolveWindowBackgroundColor()).toBe(WINDOW_BACKGROUND_DARK)

    mockState.preferencesGet.mockReturnValueOnce('')
    mockState.shouldUseDarkColors = false
    expect(resolveWindowBackgroundColor()).toBe(WINDOW_BACKGROUND_LIGHT)
  })

  it('uses custom dark theme type regardless of OS light mode', () => {
    writeFileSync(
      path.join(themesDir, 'catppuccin-mocha.json'),
      JSON.stringify({ name: 'Mocha', type: 'dark' }),
    )
    mockState.preferencesGet.mockReturnValue('catppuccin-mocha')
    mockState.shouldUseDarkColors = false

    expect(resolveWindowBackgroundColor(themesDir)).toBe(WINDOW_BACKGROUND_DARK)
  })

  it('uses custom light theme type regardless of OS dark mode', () => {
    writeFileSync(
      path.join(themesDir, 'catppuccin-latte.json'),
      JSON.stringify({ name: 'Latte', type: 'light' }),
    )
    mockState.preferencesGet.mockReturnValue('catppuccin-latte')
    mockState.shouldUseDarkColors = true

    expect(resolveWindowBackgroundColor(themesDir)).toBe(WINDOW_BACKGROUND_LIGHT)
  })

  it('falls back to OS color mode when custom theme file is missing, invalid, or unsafe', () => {
    mockState.shouldUseDarkColors = true

    mockState.preferencesGet.mockReturnValue('missing-theme')
    expect(resolveWindowBackgroundColor(themesDir)).toBe(WINDOW_BACKGROUND_DARK)

    writeFileSync(path.join(themesDir, 'broken.json'), '{not-json')
    mockState.preferencesGet.mockReturnValue('broken')
    expect(resolveWindowBackgroundColor(themesDir)).toBe(WINDOW_BACKGROUND_DARK)

    mockState.shouldUseDarkColors = false
    mockState.preferencesGet.mockReturnValue('../evil')
    expect(resolveWindowBackgroundColor(themesDir)).toBe(WINDOW_BACKGROUND_LIGHT)
  })
})
