import type { HttpResponse } from '@/composables/spaces/http/useHttpExecute'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  computed,
  createSSRApp,
  defineComponent,
  h,
  nextTick,
  ref,
  shallowRef,
  watch,
} from 'vue'
import { renderToString } from 'vue/server-renderer'

Object.assign(globalThis, {
  computed,
  ref,
  shallowRef,
  watch,
  nextTick,
})

const cleanup: Array<() => void> = []
afterEach(() => cleanup.splice(0).forEach(dispose => dispose()))

async function setup(initial: HttpResponse | null, error: string | null = null) {
  vi.resetModules()
  const isExecuting = ref(false)
  const isStreaming = ref(false)
  const lastError = ref<string | null>(error)
  const lastResponse = shallowRef<HttpResponse | null>(initial)
  const copy = vi.fn(async () => true)
  let copyClick: (() => void) | undefined

  vi.doMock('@/composables', () => ({
    useCopyToClipboard: () => copy,
    useDonations: () => ({ incrementCopy: vi.fn() }),
    useHttpExecute: () => ({ lastResponse, lastError, isExecuting, isStreaming }),
    useHttpSettings: () => ({ settings: { wrapLines: false } }),
  }))
  vi.doMock('@/composables/ai/nativeBridges', () => ({
    useNativeHttpPanelBridge: vi.fn(),
  }))
  vi.doMock('@/electron', () => ({
    i18n: { t: (key: string) => key },
  }))
  const stub = (name: string) =>
    defineComponent({
      name,
      setup(_, { slots, attrs }) {
        if (name === 'UiActionButton' && typeof attrs.onClick === 'function')
          copyClick = attrs.onClick as () => void
        return () => h(name, slots.default?.())
      },
    })
  vi.doMock('@/components/ui/shadcn/tabs', () => ({
    __v_isRef: false,
    Tabs: stub('tabs'),
    TabsList: stub('tabs-list'),
    TabsTrigger: stub('tabs-trigger'),
    TabsContent: stub('tabs-content'),
  }))
  vi.doMock('lucide-vue-next', () => ({
    Copy: stub('icon-copy'),
    LoaderCircle: stub('icon-loader'),
  }))

  const component = (await import('../ResponsePanel.vue')).default
  const app = createSSRApp({
    render: () => h(component),
  })
  for (const name of [
    'UiAlert',
    'UiActionButton',
    'UiText',
    'HttpResponseTests',
    'HttpResponseSsePanel',
    'HttpCodeViewer',
  ]) {
    app.component(name, stub(name))
  }
  const html = await renderToString(app)
  return {
    html,
    copy,
    triggerCopy: () => copyClick?.(),
  }
}

describe('responsePanel SSE handling', () => {
  it('keeps received SSE events visible alongside mid-stream error banner and copies event data consistently', async () => {
    const sseResponse: HttpResponse = {
      status: 200,
      statusText: '',
      headers: [{ key: 'content-type', value: 'text/event-stream' }],
      body: 'event: token\ndata: hello\n\nevent: token\ndata: world\n\n',
      bodyKind: 'sse',
      durationMs: 120,
      sizeBytes: 50,
      truncated: false,
      error: 'socket hang up',
      sse: {
        events: [
          { index: 1, time: 10, event: 'token', data: 'hello', sizeBytes: 5 },
          { index: 2, time: 20, event: 'token', data: 'world', sizeBytes: 5 },
        ],
        totalEvents: 2,
        droppedEvents: 0,
      },
    }

    const { html, copy, triggerCopy } = await setup(sseResponse, 'socket hang up')
    expect(html).toContain('<HttpResponseSsePanel>')
    expect(html).toContain('<UiAlert variant="error" layout="panel">')
    expect(html).toContain('spaces.http.editor.response.error: socket hang up')
    expect(html).toContain('spaces.http.editor.response.tabs.events')

    triggerCopy()
    expect(copy).toHaveBeenCalledWith('hello\nworld')
  })
})
