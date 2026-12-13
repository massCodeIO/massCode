import { describe, expect, it, vi } from 'vitest'
import { detectGlobalPickerPlatform } from '../platform'

vi.mock('electron', () => ({
  shell: { openExternal: vi.fn() },
  systemPreferences: { isTrustedAccessibilityClient: vi.fn(() => false) },
}))

describe('detectGlobalPickerPlatform', () => {
  it('detects macOS Accessibility state', () => {
    expect(
      detectGlobalPickerPlatform({
        platform: 'darwin',
        isTrustedAccessibilityClient: () => true,
      }),
    ).toEqual({
      platform: 'darwin',
      sessionType: null,
      accessibilityTrusted: true,
      pasteSupported: true,
      pasteUnavailableReason: null,
      xdotoolAvailable: null,
    })

    expect(
      detectGlobalPickerPlatform({
        platform: 'darwin',
        isTrustedAccessibilityClient: () => false,
      }),
    ).toEqual({
      platform: 'darwin',
      sessionType: null,
      accessibilityTrusted: false,
      pasteSupported: false,
      pasteUnavailableReason: 'missing_accessibility',
      xdotoolAvailable: null,
    })
  })

  it('supports paste on Windows', () => {
    expect(detectGlobalPickerPlatform({ platform: 'win32' })).toEqual({
      platform: 'win32',
      sessionType: null,
      accessibilityTrusted: null,
      pasteSupported: true,
      pasteUnavailableReason: null,
      xdotoolAvailable: null,
    })
  })

  it('detects Linux X11 with and without xdotool', () => {
    expect(
      detectGlobalPickerPlatform({
        platform: 'linux',
        env: { XDG_SESSION_TYPE: 'x11' },
        hasXdotool: () => true,
      }),
    ).toEqual({
      platform: 'linux',
      sessionType: 'x11',
      accessibilityTrusted: null,
      pasteSupported: true,
      pasteUnavailableReason: null,
      xdotoolAvailable: true,
    })

    expect(
      detectGlobalPickerPlatform({
        platform: 'linux',
        env: { DISPLAY: ':0' },
        hasXdotool: () => false,
      }),
    ).toEqual({
      platform: 'linux',
      sessionType: 'x11',
      accessibilityTrusted: null,
      pasteSupported: false,
      pasteUnavailableReason: 'missing_xdotool',
      xdotoolAvailable: false,
    })
  })

  it('marks Linux Wayland as unsupported for auto-paste', () => {
    expect(
      detectGlobalPickerPlatform({
        platform: 'linux',
        env: { XDG_SESSION_TYPE: 'wayland' },
      }).pasteUnavailableReason,
    ).toBe('wayland')

    expect(
      detectGlobalPickerPlatform({
        platform: 'linux',
        env: { WAYLAND_DISPLAY: 'wayland-0' },
      }),
    ).toEqual({
      platform: 'linux',
      sessionType: 'wayland',
      accessibilityTrusted: null,
      pasteSupported: false,
      pasteUnavailableReason: 'wayland',
      xdotoolAvailable: null,
    })
  })

  it('marks unknown OS as unsupported', () => {
    expect(
      detectGlobalPickerPlatform({ platform: 'freebsd' as NodeJS.Platform }),
    ).toEqual({
      platform: 'freebsd',
      sessionType: null,
      accessibilityTrusted: null,
      pasteSupported: false,
      pasteUnavailableReason: 'unsupported_os',
      xdotoolAvailable: null,
    })
  })
})
