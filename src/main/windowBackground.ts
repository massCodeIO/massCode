import { nativeTheme } from 'electron'
import { store } from './store'

export const WINDOW_BACKGROUND_DARK = '#212121'
export const WINDOW_BACKGROUND_LIGHT = '#ffffff'

/**
 * Resolves the initial BrowserWindow background color from stored theme preference or OS dark mode.
 */
export function resolveWindowBackgroundColor(): string {
  const theme = String(store.preferences.get('appearance.theme') || 'auto')
  if (theme === 'dark')
    return WINDOW_BACKGROUND_DARK
  if (theme === 'light')
    return WINDOW_BACKGROUND_LIGHT
  return nativeTheme.shouldUseDarkColors
    ? WINDOW_BACKGROUND_DARK
    : WINDOW_BACKGROUND_LIGHT
}
