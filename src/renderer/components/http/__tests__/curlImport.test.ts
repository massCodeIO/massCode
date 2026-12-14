import type { HttpRequestDraft } from '@/composables'
import type { ComponentOptions } from 'vue'
import { createImportResultSession } from '@/composables/importResult'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  computed,
  createRenderer,
  defineComponent,
  nextTick,
  ref,
  ssrContextKey,
  watch,
} from 'vue'
import { parseCurlCommandList } from '~/main/http/import/curl'
import { applyQueryToUrl, applyUrlToQuery } from '~/shared/httpUrlQuery'
import {
  applyParsedCurlToDraft,
  canApplyCurlToRequest,
  captureCurlDraftSnapshot,
  extractHttpImportErrorMessage,
  formatCurlImportToast,
  hasMeaningfulCurlDraftContent,
  restoreCurlDraftSnapshot,
} from '../curlImport'
import HttpCurlImportPopover from '../HttpCurlImportPopover.vue'
import HttpImportDialog from '../HttpImportDialog.vue'
import { buildCurlPreview } from '../requestPreview'

Object.assign(globalThis, { computed, nextTick, ref, watch })

const mocks = vi.hoisted(() => ({
  apply: vi.fn(),
  preview: vi.fn(),
  sonner: vi.fn(),
}))

const session = createImportResultSession()
const dialogTab = ref<'files' | 'curl'>('files')
const opening = ref(1)

vi.mock('@/composables', () => ({
  markPersistedStorageMutation: vi.fn(),
  useSonner: () => ({ sonner: mocks.sonner }),
}))
vi.mock('@/composables/useHttpImportDialog', () => ({
  useHttpImportDialog: () => ({
    beginImportApply: session.beginApply,
    canContinueImport: session.canContinue,
    captureImportResult: session.capture,
    closeImportResult: session.close,
    importDialogOpening: opening,
    importDialogTab: dialogTab,
  }),
}))
vi.mock('@/services/api', () => ({
  api: {
    httpImport: {
      postHttpImportApply: mocks.apply,
      postHttpImportPreview: mocks.preview,
    },
  },
}))
vi.mock('@/electron', () => ({
  i18n: {
    t: (key: string, opts?: { defaultValue?: string }) =>
      opts?.defaultValue ?? key,
  },
}))
vi.mock('@/components/ui/shadcn/button', () => ({ Button: {} }))
vi.mock('@/components/ui/shadcn/dialog', () => ({}))
vi.mock('@/components/ui/shadcn/popover', () => ({}))
vi.mock('@/components/ui/shadcn/tabs', () => ({}))
vi.mock('@/components/ui/shadcn/textarea', () => ({ Textarea: {} }))

function mountComponent(component: ComponentOptions, props: Record<string, unknown> = {}) {
  const renderer = createRenderer({
    createComment: () => ({}),
    createElement: () => ({}),
    createText: () => ({}),
    insert() {},
    nextSibling: () => null,
    parentNode: () => null,
    patchProp() {},
    remove() {},
    setElementText() {},
    setText() {},
  })
  let bindings: any
  const emitted: Array<[string, ...unknown[]]> = []
  const app = renderer.createApp(
    defineComponent({
      ...component,
      setup(setupProps, context) {
        const emitProxy: typeof context.emit = (event: string, ...args: unknown[]) => {
          emitted.push([event, ...args])
          context.emit(event, ...args)
        }
        bindings = component.setup!(setupProps, {
          ...context,
          emit: emitProxy,
        })
        return () => null
      },
    }),
    props,
  )
  app.provide(ssrContextKey, {})
  app.mount({})
  return { app, bindings, emitted }
}

function mountDialog(tab: 'files' | 'curl' = 'curl') {
  session.open(vi.fn())
  dialogTab.value = tab
  return mountComponent(HttpImportDialog as ComponentOptions, {
    'open': true,
    'onUpdate:open': () => {},
  })
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('curlImport helpers', () => {
  it('applies parsed cURL request cleanly and keeps url/query sync consistent', () => {
    const draft = ref<HttpRequestDraft>({
      auth: { token: 'old', type: 'bearer' },
      body: 'stale',
      bodyType: 'text',
      description: 'keep me',
      folderId: 5,
      formData: [],
      headers: [{ key: 'X-Old', value: '1' }],
      method: 'GET',
      protocol: 'websocket',
      query: [
        { enabled: true, key: 'old', value: '1' },
        { enabled: false, key: 'disabled', value: '2' },
      ],
      url: 'ws://old.test?old=1',
    })

    let syncing = false
    watch(
      () => draft.value.url,
      () => {
        if (syncing)
          return
        const next = applyUrlToQuery(draft.value.url, draft.value.query, true)
        if (JSON.stringify(next) !== JSON.stringify(draft.value.query)) {
          syncing = true
          draft.value.query = next
          syncing = false
        }
      },
      { flush: 'sync' },
    )
    watch(
      () => draft.value.query,
      () => {
        if (syncing)
          return
        const next = applyQueryToUrl(draft.value.url, draft.value.query, true)
        if (next !== draft.value.url) {
          syncing = true
          draft.value.url = next
          syncing = false
        }
      },
      { deep: true, flush: 'sync' },
    )

    applyParsedCurlToDraft(draft.value, {
      auth: { password: 'secret', type: 'basic', username: 'alice' },
      body: '{"ok":true}',
      bodyType: 'json',
      formData: [],
      headers: [{ key: 'Content-Type', value: 'application/json' }],
      method: 'POST',
      name: 'POST api',
      query: [{ key: 'expand', value: 'items' }],
      url: 'https://api.example.com/orders',
    })

    expect(draft.value).toMatchObject({
      auth: { password: 'secret', type: 'basic', username: 'alice' },
      body: '{"ok":true}',
      bodyType: 'json',
      description: 'keep me',
      folderId: 5,
      headers: [{ key: 'Content-Type', value: 'application/json' }],
      method: 'POST',
      protocol: 'http',
      query: [{ key: 'expand', value: 'items' }],
      url: 'https://api.example.com/orders?expand=items',
    })
  })

  it('extracts API 400 error message from response JSON and error object', async () => {
    const fromResponse = await extractHttpImportErrorMessage({
      response: new Response(
        JSON.stringify({ message: 'spaces.http.import.curlErrors.missingUrl' }),
        { status: 400 },
      ),
    })
    expect(fromResponse).toBe('spaces.http.import.curlErrors.missingUrl')

    const fromStructured = await extractHttpImportErrorMessage({
      error: { message: 'spaces.http.import.curlErrors.notCurl' },
    })
    expect(fromStructured).toBe('spaces.http.import.curlErrors.notCurl')
  })

  it('captures and restores draft snapshots and validates state guards and toast formatting', () => {
    const draft = ref<HttpRequestDraft>({
      auth: { token: 'old', type: 'bearer' },
      body: 'original body',
      bodyType: 'text',
      description: 'keep me',
      folderId: 5,
      formData: [],
      headers: [{ key: 'X-Old', value: '1' }],
      method: 'PUT',
      protocol: 'http',
      query: [
        { enabled: true, key: 'old', value: '1' },
        { enabled: false, key: 'disabled', value: '2' },
      ],
      url: 'https://old.test?old=1',
    })

    let syncing = false
    watch(
      () => draft.value.url,
      () => {
        if (syncing)
          return
        const next = applyUrlToQuery(draft.value.url, draft.value.query, true)
        if (JSON.stringify(next) !== JSON.stringify(draft.value.query)) {
          syncing = true
          draft.value.query = next
          syncing = false
        }
      },
      { flush: 'sync' },
    )
    watch(
      () => draft.value.query,
      () => {
        if (syncing)
          return
        const next = applyQueryToUrl(draft.value.url, draft.value.query, true)
        if (next !== draft.value.url) {
          syncing = true
          draft.value.url = next
          syncing = false
        }
      },
      { deep: true, flush: 'sync' },
    )

    const snapshot = captureCurlDraftSnapshot(draft.value)
    expect(hasMeaningfulCurlDraftContent(snapshot)).toBe(true)

    applyParsedCurlToDraft(draft.value, {
      auth: { type: 'none' },
      body: null,
      bodyType: 'none',
      formData: [],
      headers: [],
      method: 'GET',
      name: 'New',
      query: [],
      url: 'https://new.test',
    })
    expect(draft.value.url).toBe('https://new.test')

    restoreCurlDraftSnapshot(draft.value, snapshot)
    expect(draft.value).toMatchObject({
      auth: { token: 'old', type: 'bearer' },
      body: 'original body',
      bodyType: 'text',
      headers: [{ key: 'X-Old', value: '1' }],
      method: 'PUT',
      protocol: 'http',
      query: [
        { enabled: true, key: 'old', value: '1' },
        { enabled: false, key: 'disabled', value: '2' },
      ],
      url: 'https://old.test?old=1',
    })

    expect(
      hasMeaningfulCurlDraftContent({
        auth: { type: 'none' },
        body: null,
        bodyType: 'none',
        formData: [],
        headers: [],
        method: 'GET',
        protocol: 'http',
        query: [],
        url: '   ',
      }),
    ).toBe(false)

    expect(
      canApplyCurlToRequest({
        hasDraft: true,
        hasRequest: true,
        isExecuting: false,
        isImporting: false,
        isWebSocketActive: false,
        pendingCloudDownload: false,
        runtimeState: 'ready',
      }),
    ).toBe(true)
    expect(
      canApplyCurlToRequest({
        hasDraft: true,
        hasRequest: true,
        isExecuting: false,
        isImporting: false,
        isWebSocketActive: false,
        pendingCloudDownload: true,
        runtimeState: 'ready',
      }),
    ).toBe(false)
    expect(
      canApplyCurlToRequest({
        hasDraft: true,
        hasRequest: true,
        isExecuting: false,
        isImporting: false,
        isWebSocketActive: true,
        pendingCloudDownload: false,
        runtimeState: 'ready',
      }),
    ).toBe(false)

    expect(
      formatCurlImportToast({
        requests: [{} as any],
        warnings: [],
      }),
    ).toEqual({
      message: 'spaces.http.import.curlApplied',
      type: 'success',
    })

    expect(
      formatCurlImportToast({
        requests: [{} as any],
        warnings: [
          { message: 'Warning 1', source: 'cURL' },
          { message: 'Warning 2', source: 'cURL' },
        ],
      }),
    ).toEqual({
      message: 'Warning 1 spaces.http.import.moreWarnings',
      type: 'warning',
    })

    expect(
      formatCurlImportToast({
        requests: [{} as any, {} as any],
        warnings: [{ message: 'Warning 1', source: 'cURL' }],
      }),
    ).toEqual({
      message: 'spaces.http.import.curlMultipleNotice Warning 1',
      type: 'warning',
    })
  })

  it('roundtrips curl previews generated by buildCurlPreview', () => {
    const jsonPreview = buildCurlPreview(
      {
        auth: { type: 'none' },
        body: '{\n  "name": "Anton"\n}',
        bodyType: 'json',
        description: '',
        folderId: null,
        formData: [],
        headers: [{ key: 'X-Token', value: 'a\'b' }],
        method: 'POST',
        query: [{ key: 'expand', value: 'true' }],
        url: 'https://api.example.com/users',
      },
      { name: 'Create user' },
    )
    const parsedJson = parseCurlCommandList(jsonPreview).requests[0]!
    expect(parsedJson).toMatchObject({
      body: '{\n  "name": "Anton"\n}',
      bodyType: 'json',
      headers: [
        { key: 'X-Token', value: 'a\'b' },
        { key: 'Content-Type', value: 'application/json' },
      ],
      method: 'POST',
      name: 'Create user',
      query: [{ key: 'expand', value: 'true' }],
      url: 'https://api.example.com/users',
    })

    const multipartPreview = buildCurlPreview({
      auth: { type: 'none' },
      body: null,
      bodyType: 'multipart',
      description: '',
      folderId: null,
      formData: [
        { key: 'title', type: 'text', value: 'Anton' },
        { key: 'file', type: 'file', value: '/tmp/demo.txt' },
      ],
      headers: [],
      method: 'POST',
      query: [],
      url: 'https://api.example.com/upload',
    })
    const parsedMultipart = parseCurlCommandList(multipartPreview).requests[0]!
    expect(parsedMultipart).toMatchObject({
      bodyType: 'multipart',
      formData: [
        { key: 'title', type: 'text', value: 'Anton' },
        { key: 'file', type: 'file', value: '/tmp/demo.txt' },
      ],
    })
  })
})

describe('httpImportDialog cURL flow', () => {
  it('previews and applies cURL text and clears stale preview on edit', async () => {
    const { app, bindings } = mountDialog('curl')
    mocks.preview.mockResolvedValue({
      data: {
        collections: [
          {
            folders: 0,
            index: 0,
            name: 'cURL (api.example.com)',
            requests: 1,
            runtime: [],
            sampleRequests: [
              {
                method: 'GET',
                name: 'GET api',
                url: 'https://api.example.com/users',
              },
            ],
          },
        ],
        environments: [],
        warnings: [],
      },
    })
    mocks.apply.mockResolvedValue({
      data: {
        collections: 1,
        createdCollectionNames: ['cURL (api.example.com)'],
        environments: 0,
        folders: 1,
        requests: 1,
        warnings: [],
      },
    })

    try {
      bindings.curlText.value = 'curl https://api.example.com/users'
      await nextTick()
      await bindings.previewCurl()

      expect(mocks.preview).toHaveBeenCalledWith({
        curl: 'curl https://api.example.com/users',
      })
      expect(bindings.preview.value.collections[0].requests).toBe(1)

      await bindings.applyImport()
      expect(mocks.apply).toHaveBeenCalledWith({
        curl: 'curl https://api.example.com/users',
      })
      expect(mocks.sonner).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'success' }),
      )

      bindings.curlText.value = 'curl https://api.example.com/other'
      await nextTick()
      expect(bindings.preview.value).toBeNull()
    }
    finally {
      app.unmount()
    }
  })

  it('displays server 400 validation error message on invalid cURL preview', async () => {
    const { app, bindings } = mountDialog('curl')
    mocks.preview.mockRejectedValue({
      response: new Response(
        JSON.stringify({ message: 'spaces.http.import.curlErrors.notCurl' }),
        { status: 400 },
      ),
    })

    try {
      bindings.curlText.value = 'not curl'
      await nextTick()
      await bindings.previewCurl()

      expect(bindings.preview.value).toBeNull()
      expect(bindings.errorMessage.value).toBe(
        'spaces.http.import.curlErrors.notCurl',
      )
    }
    finally {
      app.unmount()
    }
  })

  it('ignores stale previewCurl response when switching tabs before it resolves', async () => {
    const { app, bindings } = mountDialog('curl')
    let resolvePreview!: (value: unknown) => void
    mocks.preview.mockReturnValue(
      new Promise((resolve) => {
        resolvePreview = resolve
      }),
    )

    try {
      bindings.curlText.value = 'curl https://api.example.com/slow'
      await nextTick()

      const pending = bindings.previewCurl()
      expect(bindings.isPreviewing.value).toBe(true)

      dialogTab.value = 'files'
      await nextTick()
      expect(bindings.isPreviewing.value).toBe(false)

      resolvePreview({
        data: {
          collections: [{ folders: 0, index: 0, name: 'Late', requests: 1, runtime: [] }],
          environments: [],
          warnings: [],
        },
      })
      await pending

      expect(bindings.preview.value).toBeNull()
      expect(bindings.isPreviewing.value).toBe(false)
    }
    finally {
      app.unmount()
    }
  })
})

describe('httpCurlImportPopover flow', () => {
  it('preserves input on outside close, shows inline error on failure, and clears on cancel/success', async () => {
    const { app, bindings, emitted } = mountComponent(
      HttpCurlImportPopover as ComponentOptions,
      { disabled: false },
    )

    try {
      bindings.open.value = true
      bindings.command.value = 'curl https://api.example.com/users'
      await nextTick()

      // Closing popover without clicking Cancel preserves command text.
      bindings.open.value = false
      await nextTick()
      expect(bindings.command.value).toBe('curl https://api.example.com/users')

      bindings.open.value = true
      await nextTick()
      bindings.submit()

      expect(emitted).toHaveLength(1)
      const [, sentCommand, callbacks] = emitted[0]! as [
        string,
        string,
        { onError: (msg: string) => void, onSuccess: () => void },
      ]
      expect(sentCommand).toBe('curl https://api.example.com/users')

      callbacks.onError('Invalid cURL command')
      expect(bindings.errorMessage.value).toBe('Invalid cURL command')
      expect(bindings.open.value).toBe(true)

      callbacks.onSuccess()
      expect(bindings.command.value).toBe('')
      expect(bindings.errorMessage.value).toBe('')
      expect(bindings.open.value).toBe(false)

      bindings.open.value = true
      bindings.command.value = 'curl https://api.example.com/draft'
      await nextTick()
      bindings.cancel()
      expect(bindings.command.value).toBe('')
      expect(bindings.errorMessage.value).toBe('')
      expect(bindings.open.value).toBe(false)
    }
    finally {
      app.unmount()
    }
  })
})
