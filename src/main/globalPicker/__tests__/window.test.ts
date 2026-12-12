import { describe, expect, it, vi } from 'vitest'
import { computePickerWindowBounds, PICKER_HEIGHT, PICKER_WIDTH } from '../window'

vi.mock('electron', () => ({
  app: { hide: vi.fn() },
  BrowserWindow: vi.fn(),
  nativeTheme: { shouldUseDarkColors: false },
  screen: {
    getCursorScreenPoint: vi.fn(() => ({ x: 0, y: 0 })),
    getDisplayNearestPoint: vi.fn(() => ({
      workArea: { x: 0, y: 0, width: 1440, height: 900 },
    })),
  },
}))

describe('computePickerWindowBounds', () => {
  it('centers horizontally and places in upper third on standard display', () => {
    const bounds = computePickerWindowBounds({
      x: 0,
      y: 25,
      width: 1440,
      height: 875,
    })

    expect(bounds).toEqual({
      x: (1440 - PICKER_WIDTH) / 2,
      y: 25 + Math.round(875 * 0.2),
      width: PICKER_WIDTH,
      height: PICKER_HEIGHT,
    })
  })

  it('supports secondary monitors with negative coordinates', () => {
    const bounds = computePickerWindowBounds({
      x: -1920,
      y: 0,
      width: 1920,
      height: 1080,
    })

    expect(bounds.x).toBe(-1920 + (1920 - PICKER_WIDTH) / 2)
    expect(bounds.y).toBe(Math.round(1080 * 0.2))
    expect(bounds.width).toBe(PICKER_WIDTH)
    expect(bounds.height).toBe(PICKER_HEIGHT)
  })

  it('clamps bounds inside small workArea', () => {
    const bounds = computePickerWindowBounds({
      x: 100,
      y: 50,
      width: 500,
      height: 360,
    })

    expect(bounds.x).toBe(100)
    expect(bounds.y).toBe(50)
    expect(bounds.width).toBe(500)
    expect(bounds.height).toBe(360)
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(50 + 360)
  })
})
