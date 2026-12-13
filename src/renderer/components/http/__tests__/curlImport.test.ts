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
import { applyQueryToUrl, applyUrlToQuery } from '~/shared/httpUrlQuery'
import { applyParsedCurlToDraft, extractHttpImportErrorMessage } from '../curlImport'
import HttpImportDialog from '../HttpImportDialog.vue'

Object.assign(globalThis, { computed, ref, watch })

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
vi.mock('@/components/ui/shadcn/tabs', () => ({}))

function mountDialog(tab: 'files' | 'curl' = 'curl') {
  session.open(vi.fn())
  dialogTab.value = tab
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
  const component = HttpImportDialog as ComponentOptions
  const app = renderer.createApp(
    defineComponent({
      ...component,
      setup(props, context) {
        bindings = component.setup!(props, context)
        return () => null
      },
    }),
    {
      'open': true,
      'onUpdate:open': () => {},
    },
  )
  app.provide(ssrContextKey, {})
  app.mount({})
  return { app, bindings }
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
})
