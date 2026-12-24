import { describe, expect, it } from 'vitest'
import { createMainMenuContext } from '../context'

const contentSort = {
  code: { sort: 'updatedAt', order: 'DESC' },
  notes: { sort: 'name', order: 'ASC' },
  http: { sort: 'createdAt', order: 'DESC' },
  math: { sort: 'updatedAt', order: 'ASC' },
  drawings: { sort: 'name', order: 'DESC' },
} as const

describe('createMainMenuContext', () => {
  it.each([false, true])(
    'builds code-space menu context with actual format availability=%s',
    (canFormat) => {
      const context = createMainMenuContext({
        activeSpaceId: 'code',
        compactListMode: true,
        hideCompletedTasks: false,
        contentSort,
        code: {
          canFormat,
          canPreviewCode: true,
          canPreviewJson: true,
          isCodePreviewShown: false,
          isJsonPreviewShown: true,
          layoutMode: 'list-editor',
        },
        notes: {
          hasSelectedNote: false,
          isMindmapShown: false,
          isPresentationShown: false,
          layoutMode: 'all-panels',
          mode: 'livePreview',
        },
        http: {
          layoutMode: 'all-panels',
          canSendRequest: false,
        },
      })

      expect(context.file).toEqual({
        canCreateFragment: true,
        canCreateTask: false,
        primaryAction: 'new-snippet',
        secondaryAction: 'new-folder',
      })
      expect(context.view).toEqual({
        canToggleCompactMode: true,
        canToggleHideCompletedTasks: false,
        isHideCompletedTasks: false,
        canToggleMindmap: false,
        canTogglePresentation: false,
        contentSortField: 'updatedAt',
        contentSortOrder: 'DESC',
        isCompactMode: true,
        isMindmapShown: false,
        isPresentationShown: false,
        layoutMode: 'list-editor',
        layoutModes: ['all-panels', 'list-editor', 'editor-only'],
      })
      expect(context.editor).toEqual({
        canAdjustFontSize: true,
        canSendRequest: false,
        canFormat,
        canPreviewCode: true,
        canPreviewJson: true,
        isCodePreviewShown: false,
        isJsonPreviewShown: true,
        kind: 'code',
        noteMode: null,
      })
    },
  )

  it('builds notes-space menu context with markdown view actions', () => {
    const context = createMainMenuContext({
      activeSpaceId: 'notes',
      compactListMode: false,
      hideCompletedTasks: false,
      contentSort,
      code: {
        canFormat: true,
        canPreviewCode: false,
        canPreviewJson: false,
        isCodePreviewShown: false,
        isJsonPreviewShown: false,
        layoutMode: 'all-panels',
      },
      notes: {
        hasSelectedNote: true,
        isMindmapShown: true,
        isPresentationShown: false,
        layoutMode: 'editor-only',
        mode: 'preview',
      },
      http: {
        layoutMode: 'all-panels',
        canSendRequest: false,
      },
    })

    expect(context.file).toEqual({
      canCreateFragment: false,
      canCreateTask: true,
      primaryAction: 'new-note',
      secondaryAction: 'new-folder',
    })
    expect(context.view).toEqual({
      notesInspector: { open: false, enabled: false },
      canToggleCompactMode: true,
      canToggleHideCompletedTasks: true,
      isHideCompletedTasks: false,
      canToggleMindmap: true,
      canTogglePresentation: true,
      contentSortField: 'name',
      contentSortOrder: 'ASC',
      isCompactMode: false,
      isMindmapShown: true,
      isPresentationShown: false,
      layoutMode: 'editor-only',
      layoutModes: ['all-panels', 'list-editor', 'editor-only'],
    })
    expect(context.editor).toEqual({
      canAdjustFontSize: true,
      canSendRequest: false,
      canFormat: false,
      canPreviewCode: false,
      canPreviewJson: false,
      isCodePreviewShown: false,
      isJsonPreviewShown: false,
      kind: 'notes',
      noteMode: 'preview',
    })
  })

  it('builds math-space menu context with only primary creation action', () => {
    const context = createMainMenuContext({
      activeSpaceId: 'math',
      compactListMode: true,
      hideCompletedTasks: false,
      contentSort,
      code: {
        canFormat: true,
        canPreviewCode: false,
        canPreviewJson: false,
        isCodePreviewShown: false,
        isJsonPreviewShown: false,
        layoutMode: 'all-panels',
      },
      notes: {
        hasSelectedNote: false,
        isMindmapShown: false,
        isPresentationShown: false,
        layoutMode: 'all-panels',
        mode: 'livePreview',
      },
      http: {
        layoutMode: 'all-panels',
        canSendRequest: false,
      },
    })

    expect(context.file).toEqual({
      canCreateFragment: false,
      canCreateTask: false,
      primaryAction: 'new-sheet',
      secondaryAction: null,
    })
    expect(context.view).toEqual({
      canToggleCompactMode: true,
      canToggleHideCompletedTasks: false,
      isHideCompletedTasks: false,
      canToggleMindmap: false,
      canTogglePresentation: false,
      contentSortField: 'updatedAt',
      contentSortOrder: 'ASC',
      isCompactMode: true,
      isMindmapShown: false,
      isPresentationShown: false,
      layoutMode: null,
      layoutModes: [],
    })
    expect(context.editor).toEqual({
      canAdjustFontSize: false,
      canSendRequest: false,
      canFormat: false,
      canPreviewCode: false,
      canPreviewJson: false,
      isCodePreviewShown: false,
      isJsonPreviewShown: false,
      kind: null,
      noteMode: null,
    })
  })

  it('builds drawings-space menu context with sort actions', () => {
    const context = createMainMenuContext({
      activeSpaceId: 'drawings',
      compactListMode: false,
      hideCompletedTasks: false,
      contentSort,
      code: {
        canFormat: true,
        canPreviewCode: false,
        canPreviewJson: false,
        isCodePreviewShown: false,
        isJsonPreviewShown: false,
        layoutMode: 'all-panels',
      },
      notes: {
        hasSelectedNote: false,
        isMindmapShown: false,
        isPresentationShown: false,
        layoutMode: 'all-panels',
        mode: 'livePreview',
      },
      http: {
        layoutMode: 'all-panels',
        canSendRequest: false,
      },
    })

    expect(context.view).toEqual({
      canToggleCompactMode: false,
      canToggleHideCompletedTasks: false,
      isHideCompletedTasks: false,
      canToggleMindmap: false,
      canTogglePresentation: false,
      contentSortField: 'name',
      contentSortOrder: 'DESC',
      isCompactMode: false,
      isMindmapShown: false,
      isPresentationShown: false,
      layoutMode: null,
      layoutModes: [],
    })
  })

  it('builds http-space menu context with independent panel toggles', () => {
    const context = createMainMenuContext({
      activeSpaceId: 'http',
      compactListMode: false,
      hideCompletedTasks: false,
      contentSort,
      code: {
        canFormat: true,
        canPreviewCode: false,
        canPreviewJson: false,
        isCodePreviewShown: false,
        isJsonPreviewShown: false,
        layoutMode: 'all-panels',
      },
      notes: {
        hasSelectedNote: false,
        isMindmapShown: false,
        isPresentationShown: false,
        layoutMode: 'all-panels',
        mode: 'livePreview',
      },
      http: {
        layoutMode: 'list-editor',
        canSendRequest: true,
      },
    })

    expect(context.file).toEqual({
      canCreateFragment: false,
      canCreateTask: false,
      primaryAction: null,
      secondaryAction: null,
    })
    expect(context.view).toEqual({
      canToggleCompactMode: false,
      canToggleHideCompletedTasks: false,
      isHideCompletedTasks: false,
      canToggleMindmap: false,
      canTogglePresentation: false,
      contentSortField: 'createdAt',
      contentSortOrder: 'DESC',
      isCompactMode: false,
      isMindmapShown: false,
      isPresentationShown: false,
      layoutMode: null,
      layoutModes: [],
      httpPanels: {
        sidebar: true,
        bottom: true,
        inspector: false,
        canToggleBottom: true,
      },
    })
    expect(context.editor).toEqual({
      canAdjustFontSize: false,
      canSendRequest: true,
      canFormat: false,
      canPreviewCode: false,
      canPreviewJson: false,
      isCodePreviewShown: false,
      isJsonPreviewShown: false,
      kind: 'http',
      noteMode: null,
    })
  })

  it('disables compact mode for spaces without a list', () => {
    const context = createMainMenuContext({
      activeSpaceId: 'tools',
      compactListMode: true,
      hideCompletedTasks: false,
      contentSort,
      code: {
        canFormat: true,
        canPreviewCode: false,
        canPreviewJson: false,
        isCodePreviewShown: false,
        isJsonPreviewShown: false,
        layoutMode: 'all-panels',
      },
      notes: {
        hasSelectedNote: false,
        isMindmapShown: false,
        isPresentationShown: false,
        layoutMode: 'all-panels',
        mode: 'livePreview',
      },
      http: {
        layoutMode: 'all-panels',
        canSendRequest: false,
      },
    })

    expect(context.view).toEqual({
      canToggleCompactMode: false,
      canToggleHideCompletedTasks: false,
      isHideCompletedTasks: false,
      canToggleMindmap: false,
      canTogglePresentation: false,
      contentSortField: null,
      contentSortOrder: null,
      isCompactMode: false,
      isMindmapShown: false,
      isPresentationShown: false,
      layoutMode: null,
      layoutModes: [],
    })
  })

  it('exposes isHideCompletedTasks=true only in notes space when enabled', () => {
    const baseOptions = {
      compactListMode: false,
      hideCompletedTasks: true,
      contentSort,
      code: {
        canFormat: false,
        canPreviewCode: false,
        canPreviewJson: false,
        isCodePreviewShown: false,
        isJsonPreviewShown: false,
        layoutMode: 'all-panels' as const,
      },
      notes: {
        hasSelectedNote: false,
        isMindmapShown: false,
        isPresentationShown: false,
        layoutMode: 'all-panels' as const,
        mode: 'livePreview' as const,
      },
      http: {
        layoutMode: 'all-panels' as const,
        canSendRequest: false,
      },
    }

    const notesContext = createMainMenuContext({
      ...baseOptions,
      activeSpaceId: 'notes',
    })
    expect(notesContext.view.canToggleHideCompletedTasks).toBe(true)
    expect(notesContext.view.isHideCompletedTasks).toBe(true)

    const codeContext = createMainMenuContext({
      ...baseOptions,
      activeSpaceId: 'code',
    })
    expect(codeContext.view.canToggleHideCompletedTasks).toBe(false)
    expect(codeContext.view.isHideCompletedTasks).toBe(false)
  })
})
