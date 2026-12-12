import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, ref } from 'vue'
import { useGlobalPicker } from '../useGlobalPicker'

Object.assign(globalThis, {
  computed,
  ref,
})

vi.mock('@/electron', () => ({
  ipc: {
    invoke: vi.fn(),
    on: vi.fn(),
    removeListeners: vi.fn(),
  },
}))

function createMockDeps() {
  const details = new Map([
    [
      1,
      {
        id: 1,
        name: 'Prompt Pack',
        contents: [
          { id: 101, label: 'System', value: 'System prompt', language: 'markdown' },
          { id: 102, label: 'User', value: 'User prompt', language: 'markdown' },
        ],
      },
    ],
    [
      2,
      {
        id: 2,
        name: 'SQL Helper',
        contents: [
          { id: 201, label: 'Query', value: 'SELECT 1;', language: 'sql' },
        ],
      },
    ],
  ])

  return {
    getStatus: vi.fn(async () => ({
      settings: {
        enabled: true,
        shortcut: 'Alt+Shift+Space',
        actionMode: 'copy' as const,
        restoreClipboard: true,
      },
      registered: true,
      registrationError: null,
      platform: {
        platform: 'darwin' as const,
        sessionType: null,
        accessibilityTrusted: true,
        pasteSupported: true,
        pasteUnavailableReason: null,
        xdotoolAvailable: null,
      },
    })),
    search: vi.fn(async () => ({
      items: [
        {
          id: 1,
          name: 'Prompt Pack',
          description: null,
          folder: { id: 10, name: 'AI Prompts' },
          tags: [],
          contents: [
            { id: 101, label: 'System', language: 'markdown' },
            { id: 102, label: 'User', language: 'markdown' },
          ],
          updatedAt: 200,
        },
        {
          id: 2,
          name: 'SQL Helper',
          description: null,
          folder: null,
          tags: [],
          contents: [{ id: 201, label: 'Query', language: 'sql' }],
          updatedAt: 100,
        },
      ],
      strongCount: 2,
      meaning: 'off' as const,
      folders: [{ id: 10, name: 'AI Prompts' }],
    })),
    getSnippet: vi.fn(async (id: number) => details.get(id) ?? null),
    execute: vi.fn(async () => ({ outcome: 'copied' as const })),
    hide: vi.fn(async () => {}),
    openInApp: vi.fn(async () => true),
  }
}

describe('useGlobalPicker', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('loads snippets and switches between snippets and fragment tabs', async () => {
    const deps = createMockDeps()
    const picker = useGlobalPicker(deps)

    await picker.refreshOnShow()
    await vi.runAllTimersAsync()

    expect(picker.results.value).toHaveLength(2)
    expect(picker.activeSnippet.value?.id).toBe(1)
    expect(picker.activeFragment.value?.value).toBe('System prompt')

    picker.cycleFragment(1)
    expect(picker.activeContentIndex.value).toBe(1)
    expect(picker.activeFragment.value?.value).toBe('User prompt')

    picker.moveSnippetSelection(1)
    await vi.runAllTimersAsync()
    expect(picker.activeSnippet.value?.id).toBe(2)
    expect(picker.activeContentIndex.value).toBe(0)
    expect(picker.activeFragment.value?.value).toBe('SELECT 1;')
  })

  it('executes copy on active fragment, shows feedback and hides picker', async () => {
    const deps = createMockDeps()
    const picker = useGlobalPicker(deps)

    await picker.refreshOnShow()
    picker.selectFragment(1)
    await picker.execute()

    expect(deps.execute).toHaveBeenCalledWith({
      snippetId: 1,
      contentId: 102,
      mode: 'copy',
      query: '',
    })
    expect(picker.copiedFeedback.value).toBe(true)
    expect(deps.hide).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(150)
    expect(picker.copiedFeedback.value).toBe(false)
    expect(deps.hide).toHaveBeenCalledTimes(1)
  })

  it('restores lastContentId tab and keeps selectedFolderId across refreshOnShow', async () => {
    const deps = createMockDeps()
    deps.search.mockResolvedValueOnce({
      items: [
        {
          id: 1,
          name: 'Prompt Pack',
          description: null,
          folder: { id: 10, name: 'AI Prompts' },
          tags: [],
          contents: [
            { id: 101, label: 'System', language: 'markdown' },
            { id: 102, label: 'User', language: 'markdown' },
          ],
          updatedAt: 200,
          lastContentId: 102,
          isFrequent: true,
        },
      ],
      strongCount: 1,
      meaning: 'off' as const,
      folders: [{ id: 10, name: 'AI Prompts' }],
    })

    const picker = useGlobalPicker(deps)
    picker.selectedFolderId.value = 10

    await picker.refreshOnShow()
    await vi.runAllTimersAsync()

    expect(picker.selectedFolderId.value).toBe(10)
    expect(deps.search).toHaveBeenCalledWith({
      query: '',
      mode: 'words',
      folderId: 10,
    })
    expect(picker.activeContentIndex.value).toBe(1)
    expect(picker.activeFragment.value?.id).toBe(102)
    expect(picker.frequentCount.value).toBe(1)
  })

  it('caches snippet details and prefetches neighbor snippets', async () => {
    const deps = createMockDeps()
    const picker = useGlobalPicker(deps)

    await picker.refreshOnShow()
    await vi.runAllTimersAsync()

    expect(deps.getSnippet).toHaveBeenCalledTimes(2)
    deps.getSnippet.mockClear()

    picker.moveSnippetSelection(1)
    expect(picker.activeSnippet.value?.id).toBe(2)
    expect(picker.activeFragment.value?.value).toBe('SELECT 1;')
    expect(deps.getSnippet).not.toHaveBeenCalled()

    picker.moveSnippetSelection(-1)
    expect(picker.activeSnippet.value?.id).toBe(1)
    expect(picker.activeFragment.value?.value).toBe('System prompt')
    expect(deps.getSnippet).not.toHaveBeenCalled()
  })
})
