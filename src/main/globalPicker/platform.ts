import type {
  GlobalPickerPlatformInfo,
  GlobalPickerSessionType,
} from '../../shared/globalPicker'
import { execFileSync } from 'node:child_process'
import process from 'node:process'
import { shell, systemPreferences } from 'electron'

export interface PlatformDeps {
  platform?: NodeJS.Platform
  env?: NodeJS.ProcessEnv
  isTrustedAccessibilityClient?: (prompt: boolean) => boolean
  hasXdotool?: () => boolean
}

let cachedXdotoolAvailable: boolean | null = null

export function checkXdotoolAvailable(): boolean {
  if (cachedXdotoolAvailable !== null)
    return cachedXdotoolAvailable

  try {
    execFileSync('which', ['xdotool'], { stdio: 'ignore' })
    cachedXdotoolAvailable = true
  }
  catch {
    cachedXdotoolAvailable = false
  }

  return cachedXdotoolAvailable
}

export function resetXdotoolCacheForTest(): void {
  cachedXdotoolAvailable = null
}

function detectLinuxSessionType(env: NodeJS.ProcessEnv): GlobalPickerSessionType {
  const sessionType = (env.XDG_SESSION_TYPE || '').trim().toLowerCase()
  if (sessionType === 'wayland' || env.WAYLAND_DISPLAY)
    return 'wayland'
  if (sessionType === 'x11' || env.DISPLAY)
    return 'x11'
  return 'unknown'
}

/**
 * Определяет текущую ОС, сессию (X11/Wayland) и доступность авто-вставки.
 */
export function detectGlobalPickerPlatform(
  deps: PlatformDeps = {},
): GlobalPickerPlatformInfo {
  const platform = deps.platform ?? process.platform
  const env = deps.env ?? process.env

  if (platform === 'darwin') {
    const checkAccessibility
      = deps.isTrustedAccessibilityClient
        ?? ((prompt: boolean) =>
          systemPreferences.isTrustedAccessibilityClient(prompt))
    const accessibilityTrusted = Boolean(checkAccessibility(false))

    return {
      platform,
      sessionType: null,
      accessibilityTrusted,
      pasteSupported: accessibilityTrusted,
      pasteUnavailableReason: accessibilityTrusted
        ? null
        : 'missing_accessibility',
      xdotoolAvailable: null,
    }
  }

  if (platform === 'win32') {
    return {
      platform,
      sessionType: null,
      accessibilityTrusted: null,
      pasteSupported: true,
      pasteUnavailableReason: null,
      xdotoolAvailable: null,
    }
  }

  if (platform === 'linux') {
    const sessionType = detectLinuxSessionType(env)
    if (sessionType === 'wayland') {
      return {
        platform,
        sessionType,
        accessibilityTrusted: null,
        pasteSupported: false,
        pasteUnavailableReason: 'wayland',
        xdotoolAvailable: null,
      }
    }

    const xdotoolAvailable = (deps.hasXdotool ?? checkXdotoolAvailable)()
    return {
      platform,
      sessionType,
      accessibilityTrusted: null,
      pasteSupported: xdotoolAvailable,
      pasteUnavailableReason: xdotoolAvailable ? null : 'missing_xdotool',
      xdotoolAvailable,
    }
  }

  return {
    platform,
    sessionType: null,
    accessibilityTrusted: null,
    pasteSupported: false,
    pasteUnavailableReason: 'unsupported_os',
    xdotoolAvailable: null,
  }
}

export function requestMacAccessibilityPermission(): boolean {
  if (process.platform !== 'darwin')
    return false

  const trusted = systemPreferences.isTrustedAccessibilityClient(true)
  if (!trusted) {
    void shell.openExternal(
      'x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility',
    )
  }
  return trusted
}
