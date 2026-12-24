import { afterEach, describe, expect, it, vi } from 'vitest'
import { HTTP_PREVIEW_FORMATS } from '../../../shared/httpPreview'

type State = Record<string, any>

let persistedStateByName: Record<string, State> = {}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function mergeState(base: State, patch: State): State {
  const result = clone(base)

  for (const [key, value] of Object.entries(patch)) {
    const current = result[key]

    if (
      value
      && typeof value === 'object'
      && !Array.isArray(value)
      && current
      && typeof current === 'object'
      && !Array.isArray(current)
    ) {
      result[key] = mergeState(current, value)
      continue
    }

    result[key] = clone(value)
  }

  return result
}

function getByPath(state: State, key: string): unknown {
  return key.split('.').reduce<unknown>((acc, segment) => {
    if (!acc || typeof acc !== 'object') {
      return undefined
    }

    return (acc as State)[segment]
  }, state)
}

function setByPath(state: State, key: string, value: unknown): void {
  const segments = key.split('.')
  let cursor = state

  for (let index = 0; index < segments.length - 1; index += 1) {
    const segment = segments[index]
    const next = cursor[segment]

    if (!next || typeof next !== 'object' || Array.isArray(next)) {
      cursor[segment] = {}
    }

    cursor = cursor[segment] as State
  }

  cursor[segments[segments.length - 1]] = value
}

vi.mock('electron-store', () => {
  class MockStore {
    private state: State

    constructor(options?: { defaults?: State, name?: string }) {
      const persistedState = options?.name
        ? persistedStateByName[options.name] || {}
        : {}

      this.state = mergeState(options?.defaults || {}, persistedState)
    }

    get(key?: string): unknown {
      if (!key) {
        return this.state
      }

      return getByPath(this.state, key)
    }

    set(key: string | State, value?: unknown): void {
      if (typeof key === 'string') {
        setByPath(this.state, key, value)
        return
      }

      this.state = mergeState(this.state, key)
    }

    clear(): void {
      this.state = {}
    }

    get store(): State {
      return this.state
    }

    set store(value: State) {
      this.state = clone(value)
    }
  }

  return { default: MockStore }
})

afterEach(() => {
  persistedStateByName = {}
  vi.resetModules()
})

describe('preferences store sanitization', () => {
  it.each([undefined, null, 'true', 1, false, true])(
    'enables MCP only for explicit true (%s)',
    async (enabled) => {
      persistedStateByName.preferences = { api: { mcp: { enabled } } }
      const { default: preferences } = await import('../module/preferences')
      expect(preferences.get('api.mcp.enabled')).toBe(enabled === true)
    },
  )

  it('defaults MCP to disabled for existing preferences', async () => {
    persistedStateByName.preferences = { api: { port: 4321 } }
    const { default: preferences } = await import('../module/preferences')
    expect(preferences.get('api.mcp.enabled')).toBe(false)
    expect(preferences.get('api.mcp.allowEdits')).toBe(false)
  })

  it.each([
    [{ enabled: true }, true],
    [{ enabled: false }, false],
    [{ enabled: true, allowEdits: false }, false],
    [{ enabled: false, allowEdits: true }, true],
    [{ enabled: true, allowEdits: 'true' }, true],
    [{ enabled: false, allowEdits: 'true' }, false],
  ])('migrates MCP edit permission from %o', async (mcp, allowEdits) => {
    persistedStateByName.preferences = { api: { mcp } }
    const { default: preferences } = await import('../module/preferences')
    expect(preferences.get('api.mcp.allowEdits')).toBe(allowEdits)
  })

  it.each(['locale', 'dd.MM.yyyy', 'MM/dd/yyyy', 'dd/MM/yyyy', 'yyyy-MM-dd'])(
    'keeps saved date format %s',
    async (dateFormat) => {
      persistedStateByName.preferences = { appearance: { dateFormat } }
      const { default: preferences } = await import('../module/preferences')
      expect(preferences.get('appearance.dateFormat' as any)).toBe(dateFormat)
    },
  )

  it.each([undefined, null, 'invalid', 42])(
    'defaults missing or invalid date format %s to locale',
    async (dateFormat) => {
      persistedStateByName.preferences = { appearance: { dateFormat } }
      const { default: preferences } = await import('../module/preferences')
      expect(preferences.get('appearance.dateFormat' as any)).toBe('locale')
    },
  )

  it('defaults table wrapping to false', async () => {
    const { default: preferences } = await import('../module/preferences')

    expect(preferences.get('editor.notes.wrapTables' as any)).toBe(false)
  })

  it('keeps valid table wrapping and rejects invalid values', async () => {
    persistedStateByName.preferences = {
      editor: { notes: { wrapTables: true } },
    }

    const { default: preferences } = await import('../module/preferences')
    expect(preferences.get('editor.notes.wrapTables' as any)).toBe(true)

    vi.resetModules()
    persistedStateByName.preferences = {
      editor: { notes: { wrapTables: 'yes' } },
    }

    const { default: invalidPreferences } = await import(
      '../module/preferences'
    )
    expect(invalidPreferences.get('editor.notes.wrapTables' as any)).toBe(
      false,
    )
  })

  it('defaults missing dock badge source to none', async () => {
    const { default: preferences } = await import('../module/preferences')

    expect(preferences.get('appearance.dockBadgeSource' as any)).toBe('none')
  })

  it('keeps a valid dock badge source and prunes stale appearance values', async () => {
    persistedStateByName.preferences = {
      appearance: {
        theme: 'dark',
        dockBadgeSource: 'notesInbox',
        stale: true,
      },
    }

    const { default: preferences } = await import('../module/preferences')

    expect(preferences.get('appearance.dockBadgeSource' as any)).toBe(
      'notesInbox',
    )
    expect(preferences.get('appearance.stale' as any)).toBeUndefined()
  })

  it('defaults an invalid dock badge source to none', async () => {
    persistedStateByName.preferences = {
      appearance: {
        dockBadgeSource: 'invalid',
      },
    }

    const { default: preferences } = await import('../module/preferences')

    expect(preferences.get('appearance.dockBadgeSource' as any)).toBe('none')
  })

  it('migrates legacy keys into grouped preferences schema and prunes stale values', async () => {
    persistedStateByName.preferences = {
      storagePath: '/custom-storage',
      apiPort: 9876,
      language: 'ru_RU',
      theme: 'dark',
      legacyRootFlag: true,
      editor: {
        fontSize: 18,
        legacyEditorFlag: true,
      },
      notesEditor: {
        fontSize: 16,
        legacyNotesEditorFlag: true,
      },
      storage: {
        vaultPath: '/custom-vault',
        legacyStorageFlag: true,
      },
      markdown: {
        scale: 1.25,
        legacyMarkdownFlag: true,
      },
    }

    const { default: preferences } = await import('../module/preferences')

    expect(preferences.get('storage.rootPath' as any)).toBe('/custom-storage')
    expect(preferences.get('api.port' as any)).toBe(9876)
    expect(preferences.get('api.integrations.enabled' as any)).toBe(false)
    expect(preferences.get('api.integrations.tokenHash' as any)).toBeNull()
    expect(preferences.get('api.integrations.tokenPreview' as any)).toBeNull()
    expect(preferences.get('localization.locale' as any)).toBe('ru_RU')
    expect(preferences.get('appearance.theme' as any)).toBe('dark')
    expect(preferences.get('editor.code.fontSize' as any)).toBe(18)
    expect(preferences.get('editor.notes.fontSize' as any)).toBe(16)
    expect(preferences.get('storage.vaultPath' as any)).toBe('/custom-vault')
    expect(preferences.get('editor.markdown.scale' as any)).toBe(1.25)

    expect(preferences.get('legacyRootFlag' as any)).toBeUndefined()
    expect(preferences.get('storagePath' as any)).toBeUndefined()
    expect(preferences.get('apiPort' as any)).toBeUndefined()
    expect(preferences.get('language' as any)).toBeUndefined()
    expect(preferences.get('theme' as any)).toBeUndefined()
    expect(preferences.get('editor.fontSize' as any)).toBeUndefined()
    expect(
      preferences.get('editor.code.legacyEditorFlag' as any),
    ).toBeUndefined()
    expect(preferences.get('notesEditor' as any)).toBeUndefined()
    expect(
      preferences.get('editor.notes.legacyNotesEditorFlag' as any),
    ).toBeUndefined()
    expect(preferences.get('storage.legacyStorageFlag' as any)).toBeUndefined()
    expect(preferences.get('markdown' as any)).toBeUndefined()
    expect(
      preferences.get('editor.markdown.legacyMarkdownFlag' as any),
    ).toBeUndefined()
  })

  it('keeps persisted http settings and prunes stale values', async () => {
    persistedStateByName.preferences = {
      http: {
        wrapLines: false,
        defaultPreviewFormat: 'curl',
        autoSwitchToResponse: false,
        skipCertificateVerification: true,
        garbage: 'bad',
      },
    }

    const { default: preferences } = await import('../module/preferences')

    expect(preferences.get('http.wrapLines' as any)).toBe(false)
    expect(preferences.get('http.defaultPreviewFormat' as any)).toBe('curl')
    expect(preferences.get('http.autoSwitchToResponse' as any)).toBe(false)
    expect(preferences.get('http.skipCertificateVerification' as any)).toBe(
      true,
    )
    expect(preferences.get('http.garbage' as any)).toBeUndefined()
  })

  it.each(HTTP_PREVIEW_FORMATS)(
    'keeps %s as the HTTP preview format',
    async (format) => {
      persistedStateByName.preferences = {
        http: { defaultPreviewFormat: format },
      }
      const { default: preferences } = await import('../module/preferences')
      expect(preferences.get('http.defaultPreviewFormat' as any)).toBe(format)
    },
  )

  it('adds sanitized defaults for invalid http settings', async () => {
    persistedStateByName.preferences = {
      http: {
        wrapLines: 'bad',
        defaultPreviewFormat: 'bad',
        autoSwitchToResponse: 'bad',
        skipCertificateVerification: 'bad',
      },
    }

    const { default: preferences } = await import('../module/preferences')

    expect(preferences.get('http.wrapLines' as any)).toBe(true)
    expect(preferences.get('http.defaultPreviewFormat' as any)).toBe('http')
    expect(preferences.get('http.autoSwitchToResponse' as any)).toBe(true)
    expect(preferences.get('http.skipCertificateVerification' as any)).toBe(
      false,
    )
  })

  it('keeps sanitized API integration settings', async () => {
    persistedStateByName.preferences = {
      api: {
        integrations: {
          enabled: true,
          tokenHash: 'hash',
          tokenPreview: 'mc_...abcd',
          stale: true,
        },
      },
    }

    const { default: preferences } = await import('../module/preferences')

    expect(preferences.get('api.integrations.enabled' as any)).toBe(true)
    expect(preferences.get('api.integrations.tokenHash' as any)).toBe('hash')
    expect(preferences.get('api.integrations.tokenPreview' as any)).toBe(
      'mc_...abcd',
    )
    expect(preferences.get('api.integrations.stale' as any)).toBeUndefined()
  })
})

describe('app store sanitization', () => {
  it('migrates legacy keys into grouped app schema and prunes stale values', async () => {
    persistedStateByName.app = {
      bounds: { width: 1200, height: 800 },
      state: {
        snippetId: 10,
        folderId: 5,
        codeLayoutMode: 'all-panels',
        legacyStateFlag: true,
      },
      code: {
        contentSort: {
          sort: 'updatedAt',
          order: 'ASC',
          garbage: 'bad',
        },
      },
      compactListMode: true,
      sizes: {
        tagsListHeight: 30,
        layout: [15, 20, 65],
        codeListLayout: [35, 65],
        notesLayout: [10, 25, 65],
        notesLayoutWithoutSidebar: [28, 72],
        notesTagsListHeight: 40,
        legacySizeFlag: true,
      },
      notesState: {
        noteId: 20,
        folderId: 7,
        isSidebarHidden: true,
        isListHidden: false,
        legacyNotesStateFlag: true,
      },
      notesEditorMode: 'preview',
      notes: {
        contentSort: {
          sort: 'name',
          order: 'DESC',
          garbage: 'bad',
        },
      },
      lastNotifiedUpdateVersion: '4.7.1',
      legacyRootFlag: true,
    }

    const { default: app } = await import('../module/app')

    expect(app.get('window.bounds' as any)).toEqual({
      width: 1200,
      height: 800,
    })
    expect(app.get('code.selection' as any)).toEqual({
      snippetId: 10,
      folderId: 5,
    })
    expect(app.get('code.layout.mode' as any)).toBe('all-panels')
    expect(app.get('code.contentSort' as any)).toEqual({
      sort: 'updatedAt',
      order: 'ASC',
    })
    expect(app.get('code.contentSort.garbage' as any)).toBeUndefined()
    expect(app.get('ui.compactListMode' as any)).toBe(true)
    expect(app.get('code.layout.tagsListHeight' as any)).toBe(200)
    expect(app.get('code.layout.threePanel' as any)).toEqual([15, 20, 65])
    expect(app.get('code.layout.twoPanel' as any)).toBeUndefined()
    expect(app.get('notes.selection' as any)).toEqual({
      noteId: 20,
      folderId: 7,
    })
    expect(app.get('notes.editorMode' as any)).toBe('preview')
    expect(app.get('notes.contentSort' as any)).toEqual({
      sort: 'name',
      order: 'DESC',
    })
    expect(app.get('notes.contentSort.garbage' as any)).toBeUndefined()
    expect(app.get('notes.layout.mode' as any)).toBe('list-editor')
    expect(app.get('notes.layout.threePanel' as any)).toEqual([10, 25, 65])
    expect(app.get('notes.layout.twoPanel' as any)).toBeUndefined()
    expect(app.get('notes.layout.tagsListHeight' as any)).toBe(200)
    expect(app.get('notifications.lastNotifiedUpdateVersion' as any)).toBe(
      '4.7.1',
    )

    expect(app.get('bounds' as any)).toBeUndefined()
    expect(app.get('state' as any)).toBeUndefined()
    expect(app.get('compactListMode' as any)).toBeUndefined()
    expect(app.get('sizes' as any)).toBeUndefined()
    expect(app.get('notesState' as any)).toBeUndefined()
    expect(app.get('notesEditorMode' as any)).toBeUndefined()
    expect(app.get('lastNotifiedUpdateVersion' as any)).toBeUndefined()
    expect(app.get('legacyRootFlag' as any)).toBeUndefined()
    expect(app.get('code.layout.legacySizeFlag' as any)).toBeUndefined()
    expect(app.get('code.selection.legacyStateFlag' as any)).toBeUndefined()
    expect(
      app.get('notes.selection.legacyNotesStateFlag' as any),
    ).toBeUndefined()
  })

  it('adds sanitized defaults for notes dashboard widget visibility', async () => {
    persistedStateByName.app = {
      notes: {
        dashboard: {
          widgets: {
            stats: false,
            recent: false,
            topLinked: true,
            garbage: 'bad',
          },
        },
      },
    }

    const { default: app } = await import('../module/app')

    expect(app.get('notes.dashboard.widgets' as any)).toEqual({
      stats: false,
      activityHeatmap: true,
      recent: false,
      graphPreview: true,
      topLinked: true,
    })
    expect(app.get('notes.dashboard.widgets.garbage' as any)).toBeUndefined()
  })

  it('keeps valid command palette recent entries and prunes invalid values', async () => {
    persistedStateByName.app = {
      commandPalette: {
        recent: [
          {
            id: 'snippet:10',
            target: 'snippet',
            targetId: '10',
            title: 'Fetch user',
            subtitle: 'TypeScript',
            spaceId: 'code',
            openedAt: 1_700_000_000_000,
          },
          {
            id: 'bad-target',
            target: 'bad',
            targetId: '10',
            title: 'Bad',
            subtitle: 'Bad',
            spaceId: 'code',
            openedAt: 1,
          },
          {
            id: 'bad-space',
            target: 'note',
            targetId: '11',
            title: 'Bad',
            subtitle: 'Bad',
            spaceId: 'bad',
            openedAt: 1,
          },
        ],
      },
    }

    const { default: app } = await import('../module/app')

    expect(app.get('commandPalette.recent' as any)).toEqual([
      {
        id: 'snippet:10',
        target: 'snippet',
        targetId: '10',
        title: 'Fetch user',
        subtitle: 'TypeScript',
        spaceId: 'code',
        openedAt: 1_700_000_000_000,
      },
    ])
  })

  it('keeps valid command palette usage entries and prunes invalid values', async () => {
    persistedStateByName.app = {
      commandPalette: {
        usage: [
          {
            id: 'snippet:10',
            target: 'snippet',
            targetId: '10',
            openedAt: 1_700_000_000_000,
            openCount: 3,
            lastQuery: 'fetch',
          },
          {
            id: 'bad-count',
            target: 'note',
            targetId: '11',
            openedAt: 1_700_000_000_000,
            openCount: 0,
          },
          {
            id: 'bad-target',
            target: 'bad',
            targetId: '12',
            openedAt: 1_700_000_000_000,
            openCount: 1,
          },
        ],
      },
    }

    const { default: app } = await import('../module/app')

    expect(app.get('commandPalette.usage' as any)).toEqual([
      {
        id: 'snippet:10',
        target: 'snippet',
        targetId: '10',
        openedAt: 1_700_000_000_000,
        openCount: 3,
        lastQuery: 'fetch',
      },
    ])
  })

  it('keeps persisted http layout values', async () => {
    persistedStateByName.app = {
      http: {
        selection: { activePanel: 'folder', folderId: 3, requestId: 7 },
        contentSort: {
          sort: 'updatedAt',
          order: 'ASC',
          garbage: 'bad',
        },
        layout: {
          mode: 'list-editor',
          treeWidth: 284,
          collectionsOpen: false,
          environmentsOpen: false,
          trashOpen: true,
          unfiledOpen: false,
          favoritesOnly: true,
          trashHeight: 140,
          environmentsListHeight: 180,
          threePanel: [20, 30],
          twoPanel: 35,
          responsePanelHeight: 360,
          garbage: 'bad',
        },
      },
    }

    const { default: app } = await import('../module/app')

    expect(app.get('http.selection' as any)).toEqual({
      activePanel: 'folder',
      folderId: 3,
      requestId: 7,
    })
    expect(app.get('http.layout.treeWidth' as any)).toBe(284)
    expect(app.get('http.layout.collectionsOpen' as any)).toBe(false)
    expect(app.get('http.layout.environmentsOpen' as any)).toBe(false)
    expect(app.get('http.layout.trashOpen' as any)).toBe(true)
    expect(app.get('http.layout.unfiledOpen' as any)).toBe(false)
    expect(app.get('http.layout.favoritesOnly' as any)).toBe(true)
    expect(app.get('http.layout.trashHeight' as any)).toBe(140)
    expect(app.get('http.layout.mode' as any)).toBe('list-editor')
    expect(app.get('http.contentSort' as any)).toEqual({
      sort: 'updatedAt',
      order: 'ASC',
    })
    expect(app.get('http.contentSort.garbage' as any)).toBeUndefined()
    expect(app.get('http.layout.environmentsListHeight' as any)).toBe(180)
    expect(app.get('http.layout.threePanel' as any)).toEqual([20, 30])
    expect(app.get('http.layout.twoPanel' as any)).toBe(35)
    expect(app.get('http.layout.responsePanelHeight' as any)).toBe(360)
    expect(app.get('http.layout.garbage' as any)).toBeUndefined()
  })

  it('keeps persisted local-space sort values', async () => {
    persistedStateByName.app = {
      math: {
        contentSort: {
          sort: 'updatedAt',
          order: 'ASC',
          garbage: 'bad',
        },
      },
      drawings: {
        contentSort: {
          sort: 'name',
          order: 'DESC',
          garbage: 'bad',
        },
      },
    }

    const { default: app } = await import('../module/app')

    expect(app.get('math.contentSort' as any)).toEqual({
      sort: 'updatedAt',
      order: 'ASC',
    })
    expect(app.get('math.contentSort.garbage' as any)).toBeUndefined()
    expect(app.get('drawings.contentSort' as any)).toEqual({
      sort: 'name',
      order: 'DESC',
    })
    expect(app.get('drawings.contentSort.garbage' as any)).toBeUndefined()
  })

  it('keeps persisted http donation counters', async () => {
    persistedStateByName.app = {
      donations: {
        copies: { http: 12 },
        created: { http: 7 },
        sent: { http: 31 },
        lastShownCopyMilestones: { http: 25 },
        lastShownCreatedMilestones: { http: 25 },
        lastShownSentMilestones: { http: 25 },
      },
    }

    const { default: app } = await import('../module/app')

    expect(app.get('donations.copies.http' as any)).toBe(12)
    expect(app.get('donations.created.http' as any)).toBe(7)
    expect(app.get('donations.sent.http' as any)).toBe(31)
    expect(app.get('donations.lastShownCopyMilestones.http' as any)).toBe(25)
    expect(app.get('donations.lastShownCreatedMilestones.http' as any)).toBe(
      25,
    )
    expect(app.get('donations.lastShownSentMilestones.http' as any)).toBe(25)
  })

  it('keeps persisted notes route when it is a valid string', async () => {
    persistedStateByName.app = {
      notes: {
        route: 'notes-space/dashboard',
      },
    }

    const { default: app } = await import('../module/app')

    expect(app.get('notes.route' as any)).toBe('notes-space/dashboard')
  })

  it('defaults announcements.iosCompanionV1Seen to false', async () => {
    const { default: app } = await import('../module/app')

    expect(app.get('announcements.iosCompanionV1Seen' as any)).toBe(false)
  })

  it('keeps explicit true for announcements.iosCompanionV1Seen and prunes stale keys', async () => {
    persistedStateByName.app = {
      announcements: {
        iosCompanionV1Seen: true,
        stale: 'ignored',
      },
    }

    const { default: app } = await import('../module/app')

    expect(app.get('announcements.iosCompanionV1Seen' as any)).toBe(true)
    expect(app.get('announcements.stale' as any)).toBeUndefined()
  })

  it.each(['true', 1, null, undefined])(
    'coerces invalid announcements.iosCompanionV1Seen (%s) to false',
    async (value) => {
      persistedStateByName.app = {
        announcements: {
          iosCompanionV1Seen: value,
        },
      }

      const { default: app } = await import('../module/app')

      expect(app.get('announcements.iosCompanionV1Seen' as any)).toBe(false)
    },
  )

  it('defaults notes.hideCompletedTasks to false and migrates legacy notes.hideCompletedTasksInFolders', async () => {
    const { default: freshApp } = await import('../module/app')
    expect(freshApp.get('notes.hideCompletedTasks' as any)).toBe(false)

    vi.resetModules()
    persistedStateByName.app = {
      notes: {
        hideCompletedTasksInFolders: true,
      },
    }

    const { default: migratedApp } = await import('../module/app')
    expect(migratedApp.get('notes.hideCompletedTasks' as any)).toBe(true)
    expect(migratedApp.get('notes.hideCompletedTasksInFolders' as any)).toBeUndefined()
  })
})
