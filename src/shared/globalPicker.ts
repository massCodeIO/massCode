import type { AiSemanticSearchResult, PaletteMatchReason } from './aiSemantic'

export const DEFAULT_GLOBAL_PICKER_SHORTCUT = 'Alt+Shift+Space'

export const GLOBAL_PICKER_ACTION_MODES = ['copy', 'paste'] as const
export type GlobalPickerActionMode = (typeof GLOBAL_PICKER_ACTION_MODES)[number]

export interface GlobalPickerSettings {
  enabled: boolean
  shortcut: string
  actionMode: GlobalPickerActionMode
  restoreClipboard: boolean
}

export interface GlobalPickerUsageEntry {
  id: string
  snippetId: number
  openedAt: number
  openCount: number
  lastQuery?: string
  lastContentId?: number
}

export type GlobalPickerSessionType = 'x11' | 'wayland' | 'unknown'
export type GlobalPickerPasteUnavailableReason =
  | 'wayland'
  | 'missing_accessibility'
  | 'missing_xdotool'
  | 'unsupported_os'

export interface GlobalPickerPlatformInfo {
  platform: NodeJS.Platform
  sessionType: GlobalPickerSessionType | null
  accessibilityTrusted: boolean | null
  pasteSupported: boolean
  pasteUnavailableReason: GlobalPickerPasteUnavailableReason | null
  xdotoolAvailable: boolean | null
}

export interface GlobalPickerStatus {
  settings: GlobalPickerSettings
  registered: boolean
  registrationError: string | null
  platform: GlobalPickerPlatformInfo
}

export interface GlobalPickerFolderItem {
  id: number
  name: string
}

export interface GlobalPickerSnippetContentMeta {
  id: number
  label: string
  language: string
}

export interface GlobalPickerSnippetItem {
  id: number
  name: string
  description: string | null
  folder: { id: number, name: string } | null
  tags: { id: number, name: string }[]
  contents: GlobalPickerSnippetContentMeta[]
  updatedAt: number
  score?: number
  reason?: PaletteMatchReason
  excerpt?: { text: string, ranges: [number, number][] }
  lastContentId?: number
  isFrequent?: boolean
}

export interface GlobalPickerSearchPayload {
  query: string
  mode: 'words' | 'full'
  folderId?: number
}

export interface GlobalPickerSearchResponse {
  items: GlobalPickerSnippetItem[]
  strongCount: number
  meaning: AiSemanticSearchResult['meaning']
  folders: GlobalPickerFolderItem[]
}

export interface GlobalPickerSnippetContentDetail {
  id: number
  label: string
  value: string | null
  language: string
}

export interface GlobalPickerSnippetDetail {
  id: number
  name: string
  contents: GlobalPickerSnippetContentDetail[]
}

export interface GlobalPickerExecutePayload {
  snippetId: number
  contentId: number
  mode?: GlobalPickerActionMode
  query?: string
}

export interface GlobalPickerExecuteResult {
  outcome: 'copied' | 'pasted' | 'copied_fallback' | 'not_found'
  reason?: GlobalPickerPasteUnavailableReason | 'paste_failed'
}

export interface GlobalPickerNavigatePayload {
  snippetId: number
  contentIndex?: number
}

const MODIFIER_TOKENS = new Map<string, string>([
  ['commandorcontrol', 'CommandOrControl'],
  ['cmdorctrl', 'CommandOrControl'],
  ['command', 'Command'],
  ['cmd', 'Command'],
  ['control', 'Control'],
  ['ctrl', 'Control'],
  ['alt', 'Alt'],
  ['option', 'Alt'],
  ['opt', 'Alt'],
  ['altgr', 'AltGr'],
  ['shift', 'Shift'],
  ['super', 'Super'],
  ['meta', 'Super'],
])

const KEY_ALIASES = new Map<string, string>([
  [' ', 'Space'],
  ['space', 'Space'],
  ['spacebar', 'Space'],
  ['esc', 'Escape'],
  ['escape', 'Escape'],
  ['enter', 'Return'],
  ['return', 'Return'],
  ['tab', 'Tab'],
  ['backspace', 'Backspace'],
  ['delete', 'Delete'],
  ['del', 'Delete'],
  ['insert', 'Insert'],
  ['home', 'Home'],
  ['end', 'End'],
  ['pageup', 'PageUp'],
  ['pagedown', 'PageDown'],
  ['arrowup', 'Up'],
  ['up', 'Up'],
  ['arrowdown', 'Down'],
  ['down', 'Down'],
  ['arrowleft', 'Left'],
  ['left', 'Left'],
  ['arrowright', 'Right'],
  ['right', 'Right'],
  ['plus', 'Plus'],
  ['+', 'Plus'],
  ['minus', 'Minus'],
  ['-', 'Minus'],
])

/**
 * Нормализует строковый ускоритель к формату Electron `globalShortcut`.
 * Возвращает пустую строку, если нет хотя бы одного модификатора и основной клавиши.
 */
export function normalizeGlobalPickerShortcut(raw: string): string {
  const parts = raw
    .split('+')
    .map(part => part.trim())
    .filter(Boolean)

  if (parts.length < 2)
    return ''

  const modifiers: string[] = []
  let mainKey = ''

  for (const part of parts) {
    const lower = part.toLowerCase()
    const mod = MODIFIER_TOKENS.get(lower)
    if (mod) {
      if (!modifiers.includes(mod))
        modifiers.push(mod)
      continue
    }

    if (mainKey)
      return ''

    const aliased = KEY_ALIASES.get(lower)
    if (aliased) {
      mainKey = aliased
    }
    else if (/^[a-z0-9]$/i.test(part)) {
      mainKey = part.toUpperCase()
    }
    else if (/^f(?:[1-9]|1\d|2[0-4])$/i.test(part)) {
      mainKey = part.toUpperCase()
    }
    else if (/^[`[\]\\;',./=-]$/.test(part)) {
      mainKey = part
    }
    else {
      return ''
    }
  }

  if (modifiers.length === 0 || !mainKey)
    return ''

  return [...modifiers, mainKey].join('+')
}
