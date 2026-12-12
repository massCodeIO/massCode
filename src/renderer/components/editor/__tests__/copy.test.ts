import type { SnippetContentsUpdate } from '@/services/api/generated'
import { EditorState } from '@codemirror/state'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  computed,
  createRenderer,
  defineComponent,
  nextTick,
  onBeforeUnmount,
  reactive,
  ref,
  ssrContextKey,
  watch,
} from 'vue'
import Editor from '../Editor.vue'
import Fragments from '../header/Fragments.vue'

const mock = vi.hoisted(() => ({
  source: 'const prompt = "hello"',
  copyToClipboard: vi.fn<(value: string, options?: { silent?: boolean }) => Promise<boolean>>(),
  incrementCopy: vi.fn(),
  sonner: vi.fn(),
  ipcInvoke: vi.fn(),
  ipcListeners: new Map<string, (...args: unknown[]) => unknown>(),
  cm: {} as any,
  snippets: {} as any,
  app: {} as any,
}))

Object.assign(globalThis, {
  computed,
  ref,
  nextTick,
  watch,
  onMounted: () => {},
  onBeforeUnmount,
  useTemplateRef: () => ref(null),
})

vi.mock('@/composables', () => ({
  useApp: () => mock.app,
  useSnippets: () => mock.snippets,
  useEditor: () => ({ settings: { fontSize: 14 }, cursorPosition: {} }),
  useTheme: () => ({ editorThemeName: ref('light'), isDark: ref(false) }),
  useSnippetUpdate: () => ({
    flushSnippetContent: vi.fn(),
    addToUpdateContentQueue: vi.fn(),
    getPendingContentUpdate: () => undefined as SnippetContentsUpdate | undefined,
    isContentUpdateBusy: () => false,
  }),
  useResizeHandle: () => {},
  useCopyToClipboard: () => mock.copyToClipboard,
  useDonations: () => ({ incrementCopy: mock.incrementCopy }),
  useSonner: () => ({ sonner: mock.sonner }),
}))

vi.mock('@/composables/ai/useAi', () => ({
  useAi: () => ({
    setContext: vi.fn(),
    setVaultContext: vi.fn(),
    registerEditor: () => () => {},
    registerWorkspace: () => () => {},
  }),
}))

vi.mock('@/composables/ai/nativeBridges', () => ({
  registerNativeBridge: () => () => {},
}))

vi.mock('@/electron', () => ({
  ipc: {
    invoke: mock.ipcInvoke,
    on: (channel: string, listener: (...args: unknown[]) => unknown) => {
      mock.ipcListeners.set(channel, listener)
    },
    off: vi.fn(),
    removeListeners: (channel: string) => {
      mock.ipcListeners.delete(channel)
    },
  },
  i18n: { t: (key: string) => key },
  store: {
    preferences: { get: () => undefined },
    app: { get: () => undefined },
  },
}))

vi.mock('@vueuse/core', () => ({
  useCssVar: () => ref(''),
  useDebounceFn: (fn: unknown) => fn,
  useEventListener: () => {},
  useResizeObserver: () => {},
}))

vi.mock('../grammars', () => ({
  loadLanguageSupport: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('@codemirror/view', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@codemirror/view')>()
  class MockEditorView {
    constructor(config: any) {
      mock.source = config.state.doc.toString()
      mock.cm.state = config.state
      return mock.cm
    }
  }
  Object.setPrototypeOf(MockEditorView, actual.EditorView)
  return { ...actual, EditorView: MockEditorView }
})

function createStubRenderer() {
  return createRenderer({
    patchProp() {},
    insert() {},
    remove() {},
    createElement: () => ({}),
    createText: () => ({}),
    createComment: () => ({}),
    setText() {},
    setElementText() {},
    parentNode: () => null,
    nextSibling: () => null,
  })
}

async function setupEditor() {
  const renderer = createStubRenderer()
  let bindings: any
  const app = renderer.createApp(
    defineComponent({
      setup() {
        bindings = Editor.setup!({} as never, { expose() {} } as never)
        return () => null
      },
    }),
  )
  app.provide(ssrContextKey, {})
  app.mount({})
  await bindings.init()
  return { bindings, app }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers()
  mock.ipcListeners.clear()
  mock.source = 'const prompt = "hello"'
  mock.copyToClipboard.mockResolvedValue(true)
  vi.stubGlobal('window', {})
  vi.stubGlobal('document', { body: {}, getElementById: () => ({}) })

  const content = ref({
    id: 2,
    label: 'Prompt',
    value: mock.source,
    language: 'typescript',
  })
  const snippet = ref({
    id: 1,
    name: 'Prompt snippet',
    contents: [content.value],
  })
  mock.snippets = {
    displayedSnippet: snippet,
    selectedSnippet: ref({ ...snippet.value }),
    displayedSnippetContent: content,
    selectedSnippetContent: content,
    selectedSnippetRecordStatus: ref('ready'),
    selectedSnippetIds: ref([1]),
    isEmpty: ref(false),
    isSearch: ref(false),
    searchQuery: ref(''),
    isAvailableToCodePreview: ref(false),
    pendingContentReorders: new Set<number>(),
    reorderSnippetContents: vi.fn(),
    addFragment: vi.fn(),
  }
  mock.app = {
    state: reactive({ snippetId: 1 }),
    isShowCodePreview: ref(false),
    isShowCodeImage: ref(false),
    isShowJsonVisualizer: ref(false),
    isFocusedSearch: ref(false),
  }
  mock.cm = {
    state: EditorState.create({ doc: mock.source }),
    scrollDOM: { scrollLeft: 0, scrollTop: 0, scrollTo: vi.fn() },
    dispatch: vi.fn((spec) => {
      mock.cm.state = mock.cm.state.update(spec).state
      mock.source = mock.cm.state.doc.toString()
    }),
    setState: vi.fn((state) => {
      mock.cm.state = state
      mock.source = state.doc.toString()
    }),
    destroy: vi.fn(),
    requestMeasure: vi.fn(),
  }
})

afterEach(() => {
  vi.useRealTimers()
})

describe('editor copy flow', () => {
  it('copies live editor text via useCopyToClipboard, increments donations, and resets copied state after 1800ms', async () => {
    const { bindings, app } = await setupEditor()

    // Simulate unsaved local typing in CodeMirror that hasn't hit selectedSnippetContent yet.
    mock.cm.state = EditorState.create({ doc: 'const live = true' })

    await bindings.copyActiveSnippetContent()

    expect(mock.copyToClipboard).toHaveBeenCalledWith('const live = true', { silent: true })
    expect(mock.incrementCopy).toHaveBeenCalledWith('code')
    expect(bindings.isCopied.value).toBe(true)

    vi.advanceTimersByTime(1799)
    expect(bindings.isCopied.value).toBe(true)

    vi.advanceTimersByTime(1)
    expect(bindings.isCopied.value).toBe(false)

    app.unmount()
  })

  it('handles main-menu:copy-snippet IPC through the same copy path', async () => {
    const { bindings, app } = await setupEditor()

    const listener = mock.ipcListeners.get('main-menu:copy-snippet')
    expect(listener).toBeDefined()

    await listener!()

    expect(mock.copyToClipboard).toHaveBeenCalledWith('const prompt = "hello"', { silent: true })
    expect(mock.incrementCopy).toHaveBeenCalledWith('code')
    expect(bindings.isCopied.value).toBe(true)

    app.unmount()
  })

  it('does not increment donations or show copied state when clipboard write fails', async () => {
    mock.copyToClipboard.mockResolvedValueOnce(false)
    const { bindings, app } = await setupEditor()

    await bindings.copyActiveSnippetContent()

    expect(mock.incrementCopy).not.toHaveBeenCalled()
    expect(bindings.isCopied.value).toBe(false)

    app.unmount()
  })

  it('resets copied state immediately when switching fragment or snippet', async () => {
    const { bindings, app } = await setupEditor()

    await bindings.copyActiveSnippetContent()
    expect(bindings.isCopied.value).toBe(true)

    mock.snippets.displayedSnippetContent.value = {
      id: 3,
      label: 'Second',
      value: 'second',
      language: 'plain_text',
    }
    await nextTick()
    expect(bindings.isCopied.value).toBe(false)

    // Trigger copy again, then switch snippetId before completion settles.
    let resolveCopy!: (value: boolean) => void
    mock.copyToClipboard.mockReturnValueOnce(
      new Promise<boolean>((resolve) => {
        resolveCopy = resolve
      }),
    )
    const pendingCopy = bindings.copyActiveSnippetContent()
    mock.app.state.snippetId = 99
    await nextTick()
    resolveCopy(true)
    await pendingCopy

    expect(bindings.isCopied.value).toBe(false)

    app.unmount()
  })

  it('exposes canCopy and emits copy from Fragments header', () => {
    const renderer = createStubRenderer()
    let bindings: any
    const emitted: string[] = []
    const app = renderer.createApp(
      defineComponent({
        setup() {
          bindings = Fragments.setup!(
            { copied: false } as never,
            {
              emit: (event: string) => emitted.push(event),
              expose() {},
            } as never,
          )
          return () => null
        },
      }),
    )
    app.provide(ssrContextKey, {})
    app.mount({})

    expect(bindings.canCopy.value).toBe(true)

    mock.snippets.selectedSnippetRecordStatus.value = 'loading'
    expect(bindings.canCopy.value).toBe(false)

    mock.snippets.selectedSnippetRecordStatus.value = 'ready'
    expect(bindings.canCopy.value).toBe(true)

    bindings.emit('copy')
    expect(emitted).toEqual(['copy'])

    app.unmount()
  })

  it('suppresses success toast when silent is true but keeps error toast on failure', async () => {
    const { useCopyToClipboard } = await vi.importActual<
      typeof import('@/composables/useCopyToClipboard')
    >('@/composables/useCopyToClipboard')
    const copy = useCopyToClipboard()

    mock.ipcInvoke.mockResolvedValueOnce(undefined)
    expect(await copy('hello', { silent: true })).toBe(true)
    expect(mock.sonner).not.toHaveBeenCalled()

    mock.ipcInvoke.mockRejectedValueOnce(new Error('clipboard unavailable'))
    expect(await copy('hello', { silent: true })).toBe(false)
    expect(mock.sonner).toHaveBeenCalledWith({
      id: 'clipboard',
      message: 'messages:error.copyFailed',
      type: 'error',
    })
  })
})
