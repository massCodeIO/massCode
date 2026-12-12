import type {
  EditorSettings,
  HttpSettings,
  MarkdownSettings,
  MathSettings,
  NotesEditorSettings,
  PreferencesStore,
  TasksSettings,
} from '../types'
import { homedir, platform } from 'node:os'
import Store from 'electron-store'
import {
  AI_PROMPT_HISTORY_DEFAULT_LIMIT,
  AI_PROMPT_HISTORY_LIMITS,
} from '../../../shared/aiPromptHistory'
import { DATE_FORMATS, DEFAULT_DATE_FORMAT } from '../../../shared/dateFormat'
import {
  DEFAULT_GLOBAL_PICKER_SHORTCUT,
  GLOBAL_PICKER_ACTION_MODES,
  normalizeGlobalPickerShortcut,
} from '../../../shared/globalPicker'
import {
  HTTP_HISTORY_DEFAULT_LIMIT,
  HTTP_HISTORY_LIMITS,
} from '../../../shared/httpHistory'
import { HTTP_PREVIEW_FORMATS } from '../../../shared/httpPreview'
import { httpTransportSchema } from '../../../shared/httpTransport'
import { EDITOR_DEFAULTS, NOTES_EDITOR_DEFAULTS } from '../constants'
import {
  asRecord,
  readEnum,
  readNullableString,
  readNumber,
  readString,
  replaceStoreIfChanged,
} from '../sanitize'

const isWin = platform() === 'win32'

const storagePath = isWin ? `${homedir()}\\massCode` : `${homedir()}/massCode`

const MATH_DEFAULTS: MathSettings = {
  locale: 'en-US',
  decimalPlaces: 6,
  dateFormat: 'numeric',
}

const HTTP_DEFAULTS: HttpSettings = {
  historyLimit: HTTP_HISTORY_DEFAULT_LIMIT,
  wrapLines: true,
  defaultPreviewFormat: 'http',
  autoSwitchToResponse: true,
  skipCertificateVerification: false,
}

const TASKS_DEFAULTS: TasksSettings = {
  autoCleanupCompleted: 'never',
}

export const GLOBAL_PICKER_DEFAULTS: PreferencesStore['globalPicker'] = {
  enabled: false,
  shortcut: DEFAULT_GLOBAL_PICKER_SHORTCUT,
  actionMode: 'copy',
  restoreClipboard: true,
}

const API_INTEGRATIONS_DEFAULTS: PreferencesStore['api']['integrations'] = {
  enabled: false,
  tokenHash: null,
  tokenPreview: null,
}

const PREFERENCES_DEFAULTS: PreferencesStore = {
  aiPromptHistoryLimit: AI_PROMPT_HISTORY_DEFAULT_LIMIT,
  appearance: {
    theme: 'auto',
    lightTheme: 'light',
    darkTheme: 'dark',
    dockBadgeSource: 'none',
    dateFormat: DEFAULT_DATE_FORMAT,
  },
  updates: {
    autoUpdate: true,
  },
  localization: {
    locale: 'en_US',
  },
  api: {
    port: 4321,
    mcp: { enabled: false, allowEdits: false },
    integrations: API_INTEGRATIONS_DEFAULTS,
  },
  storage: {
    rootPath: storagePath,
    vaultPath: null,
  },
  editor: {
    code: EDITOR_DEFAULTS,
    notes: NOTES_EDITOR_DEFAULTS,
    markdown: {
      scale: 1,
    },
  },
  math: MATH_DEFAULTS,
  http: HTTP_DEFAULTS,
  tasks: TASKS_DEFAULTS,
  globalPicker: GLOBAL_PICKER_DEFAULTS,
}

function sanitizeApiIntegrationsSettings(
  value: unknown,
): PreferencesStore['api']['integrations'] {
  const source = asRecord(value)

  return {
    enabled:
      typeof source.enabled === 'boolean'
        ? source.enabled
        : API_INTEGRATIONS_DEFAULTS.enabled,
    tokenHash: readNullableString(
      source,
      'tokenHash',
      API_INTEGRATIONS_DEFAULTS.tokenHash,
    ),
    tokenPreview: readNullableString(
      source,
      'tokenPreview',
      API_INTEGRATIONS_DEFAULTS.tokenPreview,
    ),
  }
}

function sanitizeMcpSettings(value: unknown): PreferencesStore['api']['mcp'] {
  const source = asRecord(value)
  const enabled = source.enabled === true

  return {
    enabled,
    // До появления настройки включённый MCP уже мог править HTTP-запросы,
    // поэтому без сохранённого значения сохраняем прежнее поведение.
    allowEdits:
      typeof source.allowEdits === 'boolean' ? source.allowEdits : enabled,
  }
}

function sanitizeCodeEditorSettings(value: unknown): EditorSettings {
  const source = asRecord(value)

  return {
    fontSize: readNumber(
      source,
      'fontSize',
      PREFERENCES_DEFAULTS.editor.code.fontSize,
    ),
    fontFamily: readString(
      source,
      'fontFamily',
      PREFERENCES_DEFAULTS.editor.code.fontFamily,
    ),
    wrap:
      typeof source.wrap === 'boolean'
        ? source.wrap
        : PREFERENCES_DEFAULTS.editor.code.wrap,
    tabSize: readNumber(
      source,
      'tabSize',
      PREFERENCES_DEFAULTS.editor.code.tabSize,
    ),
    trailingComma: readEnum(
      source,
      'trailingComma',
      ['all', 'none', 'es5'] as const,
      PREFERENCES_DEFAULTS.editor.code.trailingComma,
    ),
    semi:
      typeof source.semi === 'boolean'
        ? source.semi
        : PREFERENCES_DEFAULTS.editor.code.semi,
    singleQuote:
      typeof source.singleQuote === 'boolean'
        ? source.singleQuote
        : PREFERENCES_DEFAULTS.editor.code.singleQuote,
    highlightLine:
      typeof source.highlightLine === 'boolean'
        ? source.highlightLine
        : PREFERENCES_DEFAULTS.editor.code.highlightLine,
    matchBrackets:
      typeof source.matchBrackets === 'boolean'
        ? source.matchBrackets
        : PREFERENCES_DEFAULTS.editor.code.matchBrackets,
  }
}

function sanitizeNotesEditorSettings(value: unknown): NotesEditorSettings {
  const source = asRecord(value)

  return {
    fontSize: readNumber(
      source,
      'fontSize',
      PREFERENCES_DEFAULTS.editor.notes.fontSize,
    ),
    fontFamily: readString(
      source,
      'fontFamily',
      PREFERENCES_DEFAULTS.editor.notes.fontFamily,
    ),
    codeFontFamily: readString(
      source,
      'codeFontFamily',
      PREFERENCES_DEFAULTS.editor.notes.codeFontFamily,
    ),
    lineHeight: readNumber(
      source,
      'lineHeight',
      PREFERENCES_DEFAULTS.editor.notes.lineHeight,
    ),
    limitWidth:
      typeof source.limitWidth === 'boolean'
        ? source.limitWidth
        : PREFERENCES_DEFAULTS.editor.notes.limitWidth,
    wrapTables:
      typeof source.wrapTables === 'boolean'
        ? source.wrapTables
        : PREFERENCES_DEFAULTS.editor.notes.wrapTables,
    lineNumbers:
      typeof source.lineNumbers === 'boolean'
        ? source.lineNumbers
        : PREFERENCES_DEFAULTS.editor.notes.lineNumbers,
    indentSize: readNumber(
      source,
      'indentSize',
      PREFERENCES_DEFAULTS.editor.notes.indentSize,
    ),
  }
}

function sanitizeMarkdownSettings(value: unknown): MarkdownSettings {
  const source = asRecord(value)

  return {
    scale: readNumber(
      source,
      'scale',
      PREFERENCES_DEFAULTS.editor.markdown.scale,
    ),
  }
}

function sanitizeMathSettings(value: unknown): MathSettings {
  const source = asRecord(value)

  const dateFormat = readString(source, 'dateFormat', MATH_DEFAULTS.dateFormat)
  const validDateFormats = ['numeric', 'short', 'long']

  return {
    locale: readString(source, 'locale', MATH_DEFAULTS.locale),
    decimalPlaces: readNumber(
      source,
      'decimalPlaces',
      MATH_DEFAULTS.decimalPlaces,
    ),
    dateFormat: validDateFormats.includes(dateFormat)
      ? (dateFormat as MathSettings['dateFormat'])
      : MATH_DEFAULTS.dateFormat,
  }
}

function sanitizeHttpSettings(value: unknown): HttpSettings {
  const source = asRecord(value)

  return {
    transport: httpTransportSchema.catch({}).parse(source.transport ?? {}),
    historyLimit: HTTP_HISTORY_LIMITS.includes(source.historyLimit as 20)
      ? (source.historyLimit as number)
      : HTTP_HISTORY_DEFAULT_LIMIT,
    wrapLines:
      typeof source.wrapLines === 'boolean'
        ? source.wrapLines
        : HTTP_DEFAULTS.wrapLines,
    defaultPreviewFormat: readEnum(
      source,
      'defaultPreviewFormat',
      HTTP_PREVIEW_FORMATS,
      HTTP_DEFAULTS.defaultPreviewFormat,
    ),
    autoSwitchToResponse:
      typeof source.autoSwitchToResponse === 'boolean'
        ? source.autoSwitchToResponse
        : HTTP_DEFAULTS.autoSwitchToResponse,
    skipCertificateVerification:
      typeof source.skipCertificateVerification === 'boolean'
        ? source.skipCertificateVerification
        : HTTP_DEFAULTS.skipCertificateVerification,
  }
}

function sanitizeTasksSettings(value: unknown): TasksSettings {
  const source = asRecord(value)

  return {
    autoCleanupCompleted: readEnum(
      source,
      'autoCleanupCompleted',
      ['never', '1d', '7d', '30d'] as const,
      TASKS_DEFAULTS.autoCleanupCompleted,
    ),
  }
}

export function sanitizeGlobalPickerSettings(
  value: unknown,
): PreferencesStore['globalPicker'] {
  const source = asRecord(value)
  const rawShortcut = readString(
    source,
    'shortcut',
    GLOBAL_PICKER_DEFAULTS.shortcut,
  )
  const shortcut
    = normalizeGlobalPickerShortcut(rawShortcut)
      || GLOBAL_PICKER_DEFAULTS.shortcut

  return {
    enabled:
      typeof source.enabled === 'boolean'
        ? source.enabled
        : GLOBAL_PICKER_DEFAULTS.enabled,
    shortcut,
    actionMode: readEnum(
      source,
      'actionMode',
      GLOBAL_PICKER_ACTION_MODES,
      GLOBAL_PICKER_DEFAULTS.actionMode,
    ),
    restoreClipboard:
      typeof source.restoreClipboard === 'boolean'
        ? source.restoreClipboard
        : GLOBAL_PICKER_DEFAULTS.restoreClipboard,
  }
}

function sanitizePreferences(value: unknown): PreferencesStore {
  const source = asRecord(value)
  const appearanceSource = asRecord(source.appearance)
  const localizationSource = asRecord(source.localization)
  const apiSource = asRecord(source.api)
  const storageSource = asRecord(source.storage)
  const editorSource = asRecord(source.editor)
  const codeEditorSource
    = Object.keys(asRecord(editorSource.code)).length > 0
      ? asRecord(editorSource.code)
      : editorSource
  const notesEditorSource
    = Object.keys(asRecord(editorSource.notes)).length > 0
      ? asRecord(editorSource.notes)
      : asRecord(source.notesEditor)
  const markdownSource
    = Object.keys(asRecord(editorSource.markdown)).length > 0
      ? asRecord(editorSource.markdown)
      : asRecord(source.markdown)
  const mathSource = asRecord(source.math)
  const httpSource = asRecord(source.http)
  const tasksSource = asRecord(source.tasks)

  return {
    aiPromptHistoryLimit: AI_PROMPT_HISTORY_LIMITS.includes(
      source.aiPromptHistoryLimit as 20,
    )
      ? (source.aiPromptHistoryLimit as number)
      : AI_PROMPT_HISTORY_DEFAULT_LIMIT,
    appearance: {
      theme: readString(
        appearanceSource,
        'theme',
        readString(source, 'theme', PREFERENCES_DEFAULTS.appearance.theme),
      ),
      lightTheme: (() => {
        const value = readString(
          appearanceSource,
          'lightTheme',
          PREFERENCES_DEFAULTS.appearance.lightTheme,
        ).trim()
        if (!value || value === 'auto' || value === 'dark') {
          return PREFERENCES_DEFAULTS.appearance.lightTheme
        }
        return value
      })(),
      darkTheme: (() => {
        const value = readString(
          appearanceSource,
          'darkTheme',
          PREFERENCES_DEFAULTS.appearance.darkTheme,
        ).trim()
        if (!value || value === 'auto' || value === 'light') {
          return PREFERENCES_DEFAULTS.appearance.darkTheme
        }
        return value
      })(),
      dateFormat: readEnum(
        appearanceSource,
        'dateFormat',
        DATE_FORMATS,
        DEFAULT_DATE_FORMAT,
      ),
      dockBadgeSource: readEnum(
        appearanceSource,
        'dockBadgeSource',
        ['none', 'codeInbox', 'notesInbox', 'tasksDue'] as const,
        PREFERENCES_DEFAULTS.appearance.dockBadgeSource,
      ),
    },
    updates: {
      autoUpdate:
        typeof asRecord(source.updates).autoUpdate === 'boolean'
          ? Boolean(asRecord(source.updates).autoUpdate)
          : PREFERENCES_DEFAULTS.updates.autoUpdate,
    },
    localization: {
      locale: readString(
        localizationSource,
        'locale',
        readString(
          source,
          'language',
          PREFERENCES_DEFAULTS.localization.locale,
        ),
      ),
    },
    api: {
      port: readNumber(
        apiSource,
        'port',
        readNumber(source, 'apiPort', PREFERENCES_DEFAULTS.api.port),
      ),
      mcp: sanitizeMcpSettings(apiSource.mcp),
      integrations: sanitizeApiIntegrationsSettings(apiSource.integrations),
    },
    storage: {
      rootPath: readString(
        storageSource,
        'rootPath',
        readString(
          source,
          'storagePath',
          PREFERENCES_DEFAULTS.storage.rootPath,
        ),
      ),
      vaultPath: readNullableString(
        storageSource,
        'vaultPath',
        PREFERENCES_DEFAULTS.storage.vaultPath,
      ),
    },
    editor: {
      code: sanitizeCodeEditorSettings(codeEditorSource),
      notes: sanitizeNotesEditorSettings(notesEditorSource),
      markdown: sanitizeMarkdownSettings(markdownSource),
    },
    math: sanitizeMathSettings(mathSource),
    http: sanitizeHttpSettings(httpSource),
    tasks: sanitizeTasksSettings(tasksSource),
    globalPicker: sanitizeGlobalPickerSettings(source.globalPicker),
  }
}

const preferencesStore = new Store<PreferencesStore>({
  name: 'preferences',
  cwd: 'v2',
})

replaceStoreIfChanged(
  preferencesStore,
  sanitizePreferences(preferencesStore.store),
)

export default preferencesStore
