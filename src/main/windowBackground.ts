import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import { nativeTheme } from 'electron'
import { store } from './store'

export const WINDOW_BACKGROUND_DARK = '#212121'
export const WINDOW_BACKGROUND_LIGHT = '#ffffff'

const DEFAULT_THEMES_DIR = path.join(homedir(), '.massCode', 'themes')

function readCustomThemeType(
  id: string,
  themesDir: string,
): 'light' | 'dark' | null {
  const normalized = id.trim()

  if (
    !normalized
    || normalized.includes('\0')
    || normalized.includes('/')
    || normalized.includes('\\')
    || normalized === '.'
    || normalized === '..'
  ) {
    return null
  }

  const filePath = path.resolve(themesDir, `${normalized}.json`)
  const relative = path.relative(themesDir, filePath)

  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    return null
  }

  if (!existsSync(filePath)) {
    return null
  }

  try {
    const parsed = JSON.parse(readFileSync(filePath, 'utf8')) as {
      type?: unknown
    } | null
    if (parsed?.type === 'dark' || parsed?.type === 'light') {
      return parsed.type
    }
  }
  catch {
    // Игнорируем ошибку чтения или парсинга темы и откатываемся к системной теме ОС.
  }

  return null
}

/**
 * Resolves the initial BrowserWindow background color from stored theme preference or OS dark mode.
 */
export function resolveWindowBackgroundColor(
  themesDir = DEFAULT_THEMES_DIR,
): string {
  const theme = String(store.preferences.get('appearance.theme') || 'auto')
  if (theme === 'dark')
    return WINDOW_BACKGROUND_DARK
  if (theme === 'light')
    return WINDOW_BACKGROUND_LIGHT

  if (theme !== 'auto') {
    const customType = readCustomThemeType(theme, themesDir)
    if (customType === 'dark')
      return WINDOW_BACKGROUND_DARK
    if (customType === 'light')
      return WINDOW_BACKGROUND_LIGHT
  }

  return nativeTheme.shouldUseDarkColors
    ? WINDOW_BACKGROUND_DARK
    : WINDOW_BACKGROUND_LIGHT
}
