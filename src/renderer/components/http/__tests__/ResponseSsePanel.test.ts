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
  watch,
} from 'vue'

const listElRef = shallowRef<any>(null)
Object.assign(globalThis, {
  computed,
  ref,
  shallowRef,
  watch,
  nextTick,
  useTemplateRef: () => listElRef,
})

const cleanup: Array<() => void> = []
afterEach(() => cleanup.splice(0).forEach(dispose => dispose()))

async function setup() {
  vi.resetModules()
  listElRef.value = null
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

  it('pretty-prints JSON event data with memoization when formatJson is enabled and keeps non-JSON intact', async () => {
    const { state, lastResponse } = await setup()
    const event = lastResponse.value!.sse!.events[0]!
    expect(state.displayEventData(event)).toBe('{"delta":"hello"}')

    state.formatJson.value = true
    const first = state.displayEventData(event)
    expect(first).toBe('{\n  "delta": "hello"\n}')
    expect(state.displayEventData(event)).toBe(first)
    expect(state.formatEventData('[DONE]')).toBe('[DONE]')
  })

  it('auto-scrolls when trailing event index advances even at constant capped length', async () => {
    const { lastResponse } = await setup()
    const scrollTarget = { scrollTop: 0, scrollHeight: 400, clientHeight: 100 }
    listElRef.value = scrollTarget
    lastResponse.value = {
      ...lastResponse.value!,
      sse: {
        events: [
          { index: 2, time: 1001, event: 'done', data: '[DONE]', sizeBytes: 6 },
          { index: 3, time: 1002, event: 'token', data: 'next', sizeBytes: 4 },
        ],
        totalEvents: 3,
        droppedEvents: 1,
      },
    }
    await nextTick()
    await nextTick()
    expect(scrollTarget.scrollTop).toBe(400)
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
