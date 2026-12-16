import type {
  HttpGraphqlIntrospectPayload,
  HttpGraphqlIntrospectResult,
} from '~/main/types/http'
import { buildSchema, getIntrospectionQuery, graphqlSync } from 'graphql'
import { describe, expect, it, vi } from 'vitest'
import { computed, reactive, ref, shallowRef } from 'vue'

Object.assign(globalThis, { computed, ref, shallowRef })

function createIntrospection() {
  const schema = buildSchema('type Query { ping: String }')
  return graphqlSync({ schema, source: getIntrospectionQuery() })
    .data as unknown as NonNullable<HttpGraphqlIntrospectResult['introspection']>
}

async function setup() {
  vi.resetModules()
  const currentRequest = shallowRef<{
    id: number
    folderId: number | null
    pendingCloudDownload?: boolean
    runtimeState?: string
  }>({
    id: 10,
    folderId: 2,
    runtimeState: 'ready',
  })
  const isCurrentRequestLoading = ref(false)
  const currentDraft = ref({
    method: 'POST',
    url: 'https://api.example.test/graphql',
    headers: [],
    query: [],
    bodyType: 'graphql',
    body: '{}',
    formData: [],
    auth: { type: 'none' },
  })
  const activeEnvironmentId = ref<number | null>(1)
  const invoke = vi.fn<
    (channel: string, payload: HttpGraphqlIntrospectPayload) => Promise<HttpGraphqlIntrospectResult>
  >()

  vi.doMock('../useHttpRequests', () => ({
    useHttpRequests: () => ({
      currentRequest,
      currentDraft,
      isCurrentRequestLoading,
    }),
  }))
  vi.doMock('../requestRuntimeState', () => ({
    requestRuntimeDraft: ref({ transport: { followRedirects: true } }),
  }))
  vi.doMock('../useHttpEnvironments', () => ({
    useHttpEnvironments: () => ({ activeEnvironmentId }),
  }))
  vi.doMock('../useHttpSettings', () => ({
    useHttpSettings: () => ({
      settings: { skipCertificateVerification: false, transport: {} },
    }),
  }))
  vi.doMock('@/electron', () => ({
    ipc: { invoke },
    i18n: { t: (key: string) => key },
  }))

  const mod = await import('../useHttpGraphqlSchema')
  return {
    ...mod,
    currentRequest,
    isCurrentRequestLoading,
    currentDraft,
    activeEnvironmentId,
    invoke,
  }
}

describe('useHttpGraphqlSchema', () => {
  it('caches schema per (environmentId, folderId, url) and shares across requests with same endpoint', async () => {
    const ctx = await setup()
    const introspection = createIntrospection()
    ctx.invoke.mockResolvedValueOnce({
      ok: true,
      status: 200,
      durationMs: 12,
      introspection,
    })

    const { useHttpGraphqlSchema } = ctx
    const state = useHttpGraphqlSchema()
    await state.fetchSchema()

    expect(ctx.invoke).toHaveBeenCalledTimes(1)
    expect(state.currentSchema.value?.getQueryType()?.name).toBe('Query')
    expect(state.currentEntry.value?.typesCount).toBeGreaterThan(0)

    // Another request in the same folder with the same URL reuses the cached schema.
    ctx.currentRequest.value = { id: 11, folderId: 2 }
    expect(state.currentSchema.value?.getQueryType()?.name).toBe('Query')

    // Changing environment or URL scopes to a separate cache entry.
    ctx.activeEnvironmentId.value = 2
    expect(state.currentSchema.value).toBeNull()
    ctx.activeEnvironmentId.value = 1
    expect(state.currentSchema.value?.getQueryType()?.name).toBe('Query')
  })

  it('stores translated or server errors and clears them on clearSchema / reset', async () => {
    const ctx = await setup()
    ctx.invoke.mockResolvedValueOnce({
      ok: false,
      status: 403,
      durationMs: 5,
      error: 'Introspection disabled',
    })

    const state = ctx.useHttpGraphqlSchema()
    await state.fetchSchema()
    expect(state.introspectionError.value).toBe('Introspection disabled')
    expect(state.currentSchema.value).toBeNull()

    state.clearSchema()
    expect(state.introspectionError.value).toBeNull()

    ctx.invoke.mockResolvedValueOnce({
      ok: false,
      status: 200,
      durationMs: 5,
      error: 'GRAPHQL_INTROSPECTION_INVALID',
    })
    await state.fetchSchema()
    expect(state.introspectionError.value).toBe(
      'spaces.http.graphql.errors.GRAPHQL_INTROSPECTION_INVALID',
    )

    ctx.resetHttpGraphqlSchemas()
    expect(state.introspectionError.value).toBeNull()
  })

  it('ignores stale responses when a newer fetch or reset supersedes an in-flight call', async () => {
    const ctx = await setup()
    const introspection = createIntrospection()
    let resolveFirst!: (value: HttpGraphqlIntrospectResult) => void
    let resolveSecond!: (value: HttpGraphqlIntrospectResult) => void

    ctx.invoke
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFirst = resolve
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveSecond = resolve
          }),
      )

    const state = ctx.useHttpGraphqlSchema()
    const first = state.fetchSchema()
    const second = state.fetchSchema()

    resolveSecond({ ok: false, status: 500, durationMs: 4, error: 'Latest error' })
    await second
    expect(state.introspectionError.value).toBe('Latest error')

    resolveFirst({ ok: true, status: 200, durationMs: 10, introspection })
    await first
    expect(state.currentSchema.value).toBeNull()
    expect(state.introspectionError.value).toBe('Latest error')
  })

  it('tracks loading per key, translates error codes, dismisses errors without clearing schema, and enforces guards', async () => {
    const ctx = await setup()
    const introspection = createIntrospection()
    let resolveA!: (value: HttpGraphqlIntrospectResult) => void
    let resolveB!: (value: HttpGraphqlIntrospectResult) => void

    ctx.invoke
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveA = resolve
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveB = resolve
          }),
      )

    const state = ctx.useHttpGraphqlSchema()
    const fetchA = state.fetchSchema()
    expect(state.isFetching.value).toBe(true)

    ctx.currentDraft.value.url = 'https://other.example.test/graphql'
    expect(state.isFetching.value).toBe(false)
    const fetchB = state.fetchSchema()
    expect(state.isFetching.value).toBe(true)

    // Returning to A still reports A as loading while B is also loading.
    ctx.currentDraft.value.url = 'https://api.example.test/graphql'
    expect(state.isFetching.value).toBe(true)

    resolveB({ ok: false, status: 200, durationMs: 2, error: 'HTTP_CONTEXT_CHANGED' })
    await fetchB
    expect(state.isFetching.value).toBe(true)

    resolveA({ ok: true, status: 200, durationMs: 5, introspection })
    await fetchA
    expect(state.isFetching.value).toBe(false)
    expect(state.currentSchema.value).not.toBeNull()

    // Error translation + dismissError keeps cached schema intact.
    ctx.invoke.mockResolvedValueOnce({
      ok: false,
      status: null,
      durationMs: 2,
      error: 'HTTP2_HTTPS_REQUIRED',
    })
    await state.fetchSchema()
    expect(state.introspectionError.value).toBe('preferences:http.transport.HTTP2_HTTPS_REQUIRED')
    state.dismissError()
    expect(state.introspectionError.value).toBeNull()
    expect(state.currentSchema.value).not.toBeNull()

    // Silent ignore of cancelled introspection.
    ctx.invoke.mockResolvedValueOnce({
      ok: false,
      status: null,
      durationMs: 1,
      error: 'GRAPHQL_INTROSPECTION_CANCELLED',
    })
    await state.fetchSchema()
    expect(state.introspectionError.value).toBeNull()

    // Request readiness guards.
    expect(state.canFetchSchema.value).toBe(true)
    ctx.currentRequest.value = { id: 10, folderId: 2, pendingCloudDownload: true, runtimeState: 'ready' }
    expect(state.canFetchSchema.value).toBe(false)
    expect(await state.fetchSchema()).toBeNull()

    ctx.currentRequest.value = { id: 10, folderId: 2, runtimeState: 'loading' }
    expect(state.canFetchSchema.value).toBe(false)
    ctx.currentRequest.value = { id: 10, folderId: 2, runtimeState: 'ready' }
    ctx.isCurrentRequestLoading.value = true
    expect(state.canFetchSchema.value).toBe(false)
  })

  it('produces a structuredClone-safe payload when draft.auth.oauth2 is a Vue reactive proxy', async () => {
    const ctx = await setup()
    ctx.currentDraft.value = reactive({
      method: 'POST',
      url: 'https://api.example.test/graphql/oauth2',
      headers: [],
      query: [],
      bodyType: 'graphql',
      body: '{}',
      formData: [],
      auth: {
        type: 'oauth2',
        oauth2: {
          grantType: 'client_credentials',
          tokenUrl: 'https://auth.example.test/token',
          clientId: 'client-1',
        },
      },
    }) as typeof ctx.currentDraft.value
    ctx.invoke.mockImplementationOnce(async (_channel, payload) => {
      structuredClone(payload)
      return {
        ok: true,
        status: 200,
        durationMs: 5,
        introspection: createIntrospection(),
      }
    })

    const { useHttpGraphqlSchema } = ctx
    const state = useHttpGraphqlSchema()
    const result = await state.fetchSchema()
    expect(result).not.toBeNull()
  })
})
