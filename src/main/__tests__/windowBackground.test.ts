import { beforeEach, describe, expect, it, vi } from 'vitest'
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
  beforeEach(() => {
    vi.clearAllMocks()
    mockState.shouldUseDarkColors = false
    mockState.preferencesGet.mockReturnValue('auto')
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
})
