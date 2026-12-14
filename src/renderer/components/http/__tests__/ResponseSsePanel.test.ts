import type { HttpResponse } from '@/composables/spaces/http/useHttpExecute'
import type { ComponentOptions } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  computed,
  createRenderer,
  defineComponent,
  nextTick,
  ref,
  shallowRef,
  ssrContextKey,
  useTemplateRef,
  watch,
} from 'vue'

Object.assign(globalThis, {
  computed,
  ref,
  shallowRef,
  watch,
  nextTick,
  useTemplateRef,
})

const cleanup: Array<() => void> = []
afterEach(() => cleanup.splice(0).forEach(dispose => dispose()))

async function setup() {
  vi.resetModules()
  const isStreaming = ref(true)
  const stopStream = vi.fn()
  const copy = vi.fn(async () => true)
  const incrementCopy = vi.fn()
  const lastResponse = shallowRef<HttpResponse | null>({
    status: 200,
    statusText: '',
    headers: [{ key: 'content-type', value: 'text/event-stream' }],
    body: '',
    bodyKind: 'sse',
    durationMs: 12,
    sizeBytes: 64,
    truncated: false,
    sse: {
      events: [
        {
          index: 1,
          time: 1000,
          event: 'token',
          data: '{"delta":"hello"}',
          id: 'evt-1',
          sizeBytes: 17,
        },
        {
          index: 2,
          time: 1001,
          event: 'done',
          data: '[DONE]',
          sizeBytes: 6,
        },
      ],
      totalEvents: 2,
      droppedEvents: 0,
    },
  })

  vi.doMock('@/composables', () => ({
    useCopyToClipboard: () => copy,
    useDonations: () => ({ incrementCopy }),
    useHttpExecute: () => ({ lastResponse, isStreaming, stopStream }),
  }))
  vi.doMock('@/composables/useDateFormat', () => ({
    useDateFormat: () => ({ formatTime: (ts: number) => `t:${ts}` }),
  }))
  vi.doMock('@/electron', () => ({
    i18n: { t: (key: string) => key },
  }))
  vi.doMock('@/utils', () => ({
    cn: (...args: unknown[]) => args.filter(Boolean).join(' '),
  }))
  vi.doMock('@/components/ui/shadcn/button', () => ({ Button: {} }))
  vi.doMock('@/components/ui/shadcn/input', () => ({ Input: {} }))
  vi.doMock('lucide-vue-next', () => ({
    ArrowDownToLine: {},
    Braces: {},
    Copy: {},
    LoaderCircle: {},
    Search: {},
    Square: {},
    X: {},
  }))

  const component = (await import('../ResponseSsePanel.vue'))
    .default as ComponentOptions
  const renderer = createRenderer({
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
  let state: any
  const app = renderer.createApp(
    defineComponent({
      ...component,
      setup(props, context) {
        state = component.setup!(props, context)
        return () => null
      },
    }),
  )
  app.provide(ssrContextKey, {})
  app.mount({})
  cleanup.push(() => app.unmount())
  await nextTick()
  return { state, stopStream, copy, incrementCopy, isStreaming, lastResponse }
}

describe('responseSsePanel', () => {
  it('filters events by event name, data, or id', async () => {
    const { state } = await setup()
    expect(state.filteredEvents.value).toHaveLength(2)

    state.filterQuery.value = 'evt-1'
    await nextTick()
    expect(state.filteredEvents.value).toHaveLength(1)
    expect(state.filteredEvents.value[0]?.event).toBe('token')

    state.filterQuery.value = 'DONE'
    await nextTick()
    expect(state.filteredEvents.value).toHaveLength(1)
    expect(state.filteredEvents.value[0]?.event).toBe('done')
  })

  it('pretty-prints JSON event data when formatJson is enabled and keeps non-JSON intact', async () => {
    const { state } = await setup()
    expect(state.formatEventData('{"delta":"hello"}')).toBe('{"delta":"hello"}')

    state.formatJson.value = true
    expect(state.formatEventData('{"delta":"hello"}')).toBe(
      '{\n  "delta": "hello"\n}',
    )
    expect(state.formatEventData('[DONE]')).toBe('[DONE]')
  })

  it('copies event data and forwards stopStream', async () => {
    const { state, stopStream, copy, incrementCopy } = await setup()
    state.copyEventData('{"delta":"hello"}')
    expect(copy).toHaveBeenCalledWith('{"delta":"hello"}')
    expect(incrementCopy).toHaveBeenCalledWith('http')

    await state.stopStream()
    expect(stopStream).toHaveBeenCalledTimes(1)
  })
})
