import type { DateFormat } from '../../../shared/dateFormat'
import type {
  GlobalPickerSettings,
  GlobalPickerUsageEntry,
} from '../../../shared/globalPicker'
import type { HttpRequestPreviewFormat } from '../../../shared/httpPreview'
import type { CommunityThemesStoreState } from './theme'

export type SpaceLayoutMode = 'all-panels' | 'list-editor' | 'editor-only'
export type NotesEditorMode = 'raw' | 'livePreview' | 'preview'
export type ContentSortField = 'createdAt' | 'updatedAt' | 'name'
export type ContentSortOrder = 'ASC' | 'DESC'

export interface ContentSortState {
  sort: ContentSortField
  order: ContentSortOrder
}

export interface CodeState {
  snippetId?: number
  snippetContentIndex?: number
  folderId?: number
  tagId?: number
  libraryFilter?: string
}

export interface NotesState {
  noteId?: number
  folderId?: number
  tagId?: number
  libraryFilter?: string
}

export interface HttpState {
  activePanel?: 'request' | 'folder' | 'environments' | 'runner'
  requestId?: number
  folderId?: number
  libraryFilter?: string
}

export type NotesRouteName =
  | 'notes-space'
  | 'notes-space/dashboard'
  | 'notes-space/graph'

export interface NotesDashboardWidgets {
  stats: boolean
  activityHeatmap: boolean
  recent: boolean
  graphPreview: boolean
  topLinked: boolean
}

export type SpaceId = 'code' | 'tools' | 'math' | 'notes' | 'http' | 'drawings'
export type CommandPaletteRecentTarget =
  | 'space'
  | 'snippet'
  | 'note'
  | 'http-request'
export type CommandPaletteUsageTarget = CommandPaletteRecentTarget | 'command'

export interface CommandPaletteRecentEntry {
  id: string
  target: CommandPaletteRecentTarget
  targetId: string
  title: string
  subtitle: string
  spaceId: SpaceId
  openedAt: number
}

export interface CommandPaletteUsageEntry {
  id: string
  target: CommandPaletteUsageTarget
  targetId: string
  openedAt: number
  openCount: number
  lastQuery?: string
}

export interface DonationsState {
  lastActiveDay: string
  currentStreak: number
  copies: {
    code: number
    http: number
    notes: number
    math: number
    tools: number
    drawings: number
  }
  created: {
    code: number
    http: number
    notes: number
    math: number
    drawings: number
  }
  sent: {
    http: number
  }
  lastShownCopyMilestones: {
    code: number
    http: number
    notes: number
    math: number
    tools: number
    drawings: number
  }
  lastShownCreatedMilestones: {
    code: number
    http: number
    notes: number
    math: number
    drawings: number
  }
  lastShownSentMilestones: {
    http: number
  }
  shownStreakMilestones: number[]
  lastGreetingDay: string
}

export interface AppStore {
  aiPromptHistory: string[]
  window: {
    bounds: object
    devToolsOpen: boolean
  }
  ui: {
    compactListMode: boolean
  }
  code: {
    selection: CodeState
    contentSort: ContentSortState
    layout: {
      inspectorOpen?: boolean
      inspectorWidth?: number
      mode: SpaceLayoutMode
      tagsListHeight: number
      threePanel?: number[]
      twoPanel?: number
    }
  }
  notes: {
    selection: NotesState
    contentSort: ContentSortState
    route: NotesRouteName
    editorMode: NotesEditorMode
    hideCompletedTasksInFolders: boolean
    lastTasksCleanupAt: number
    dashboard: {
      widgets: NotesDashboardWidgets
    }
    layout: {
      inspectorTab?: 'outline' | 'links' | 'annotations'
      inspectorOpen?: boolean
      inspectorWidth?: number
      mode: SpaceLayoutMode
      tagsListHeight: number
      threePanel?: number[]
      twoPanel?: number
    }
  }
  http: {
    selection: HttpState
    contentSort: ContentSortState
    layout: {
      mode: SpaceLayoutMode
      bottomOpen?: boolean
      inspectorOpen?: boolean
      inspectorWidth?: number
      environmentsListHeight: number
      collectionsOpen?: boolean
      environmentsOpen?: boolean
      trashOpen?: boolean
      unfiledOpen?: boolean
      favoritesOnly?: boolean
      trashHeight?: number
      treeWidth?: number
      threePanel?: number[]
      twoPanel?: number
      responsePanelHeight?: number
    }
  }
  math: {
    contentSort: ContentSortState
  }
  communityThemes: CommunityThemesStoreState
  notifications: {
    lastNotifiedUpdateVersion: string
    lastWhatsNewVersion: string
  }
  announcements: {
    iosCompanionV1Seen: boolean
  }
  license: {
    key: string | null
    name: string | null
    email: string | null
  }
  commandPalette: {
    recent: CommandPaletteRecentEntry[]
    usage: CommandPaletteUsageEntry[]
  }
  globalPicker: {
    usage: GlobalPickerUsageEntry[]
  }
  donations: DonationsState
  drawings: {
    contentSort: ContentSortState
    activeDrawingId: string | null
    viewport: Record<string, DrawingViewportState>
  }
  activeSpaceId: SpaceId
}

export interface DrawingViewportState {
  scrollX: number
  scrollY: number
  zoom: number
}

export interface EditorSettings {
  fontSize: number
  fontFamily: string
  wrap: boolean
  tabSize: number
  trailingComma: 'all' | 'none' | 'es5'
  semi: boolean
  singleQuote: boolean
  highlightLine: boolean
  matchBrackets: boolean
}

export interface MarkdownSettings {
  scale: number
}

export interface StorageSettings {
  vaultPath: string | null
}

export interface NotesEditorSettings {
  fontSize: number
  fontFamily: string
  codeFontFamily: string
  lineHeight: number
  limitWidth: boolean
  wrapTables: boolean
  lineNumbers: boolean
  indentSize: number
}

export interface MathSettings {
  locale: string
  decimalPlaces: number
  dateFormat: 'numeric' | 'short' | 'long'
}

export interface HttpSettings {
  transport?: import('../../../shared/httpTransport').HttpTransport
  historyLimit: number
  wrapLines: boolean
  defaultPreviewFormat: HttpRequestPreviewFormat
  autoSwitchToResponse: boolean
  skipCertificateVerification: boolean
}

export interface UpdatesSettings {
  autoUpdate: boolean
}

export type TasksAutoCleanupInterval = 'never' | '1d' | '7d' | '30d'
export type DockBadgeSource = 'none' | 'codeInbox' | 'notesInbox' | 'tasksDue'

export interface TasksSettings {
  autoCleanupCompleted: TasksAutoCleanupInterval
}

export interface PreferencesStore {
  aiPromptHistoryLimit: number
  appearance: {
    theme: string
    lightTheme: string
    darkTheme: string
    dockBadgeSource: DockBadgeSource
    dateFormat: DateFormat
  }
  updates: UpdatesSettings
  localization: {
    locale: string
  }
  api: {
    port: number
    mcp: {
      enabled: boolean
      allowEdits: boolean
    }
    integrations: {
      enabled: boolean
      tokenHash: string | null
      tokenPreview: string | null
    }
  }
  storage: StorageSettings & {
    rootPath: string
  }
  editor: {
    code: EditorSettings
    notes: NotesEditorSettings
    markdown: MarkdownSettings
  }
  math: MathSettings
  http: HttpSettings
  tasks: TasksSettings
  globalPicker: GlobalPickerSettings
}

export interface MathSheet {
  id: string
  name: string
  content: string
  createdAt: number
  updatedAt: number
}

export interface MathNotebookStore {
  sheets: MathSheet[]
  activeSheetId: string | null
}

export type MathNotebookChange =
  | { type: 'create', sheet: MathSheet }
  | {
    type: 'edit'
    id: string
    fields: Partial<Pick<MathSheet, 'content' | 'name'>> &
      Pick<MathSheet, 'updatedAt'>
  }
  | { type: 'delete', id: string }
  | { type: 'select', id: string | null }

export interface CurrencyRatesCache {
  rates: Record<string, number>
  fetchedAt: number
}

export interface CurrencyRatesStore {
  cache: CurrencyRatesCache | null
}

/**
 * Значения secret-переменных HTTP-окружений: зашифрованные строки в разрезе
 * vault (хэш пути) → storage scope окружения → имя переменной. Хранится вне vault,
 * потому что vault синхронизируется через облачную папку.
 */
export interface HttpSecretsStore {
  vaults: Record<string, Record<string, Record<string, string>>>
}

export interface StoreBridge<_T extends Record<string, any>> {
  get: <V = unknown>(name: string) => V
  set: (name: string, value: unknown) => void
  delete: (name: string) => void
}

export interface Store {
  app: StoreBridge<AppStore>
  preferences: StoreBridge<PreferencesStore>
  mathNotebook: StoreBridge<MathNotebookStore>
}
