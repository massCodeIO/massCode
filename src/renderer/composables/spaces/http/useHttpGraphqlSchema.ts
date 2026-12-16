import type { GraphQLSchema, IntrospectionQuery } from 'graphql'
import type {
  HttpGraphqlIntrospectPayload,
  HttpGraphqlIntrospectResult,
} from '~/main/types/http'
import { i18n, ipc } from '@/electron'
import { buildClientSchema } from 'graphql'
import { cloneHttpAuth } from '~/shared/httpAuth'
import { requestRuntimeDraft } from './requestRuntimeState'
import { useHttpEnvironments } from './useHttpEnvironments'
import { formatHttpOAuth2Error } from './useHttpOAuth2'
import { useHttpRequests } from './useHttpRequests'
import { useHttpSettings } from './useHttpSettings'

export interface GraphqlSchemaCacheEntry {
  schema: GraphQLSchema
  introspection: IntrospectionQuery
  fetchedAt: number
  endpoint: string
  typesCount: number
}

const TRANSPORT_ERROR_CODES = new Set([
  'HTTP2_HTTPS_REQUIRED',
  'HTTP2_NOT_NEGOTIATED',
  'HTTP_URL_ENCODING_REQUIRED',
  'HTTP_REDIRECT_PROTOCOL',
  'HTTP_REDIRECT_LIMIT',
])

const schemaCache = shallowRef(new Map<string, GraphqlSchemaCacheEntry>())
const loadingKeys = shallowRef(new Set<string>())
const errorByKey = ref<Record<string, string | null>>({})
const explorerOpen = ref(false)
const fetchTokens = new Map<string, number>()

const { currentDraft, currentRequest, isCurrentRequestLoading }
  = useHttpRequests()
const { activeEnvironmentId } = useHttpEnvironments()
const { settings } = useHttpSettings()

export function buildSchemaCacheKey(
  environmentId: number | null,
  folderId: number | null | undefined,
  url: string,
): string {
  return `${environmentId ?? 'none'}::${folderId ?? 'root'}::${url.trim()}`
}

function formatIntrospectionError(message: string): string {
  if (
    message.startsWith('GRAPHQL_INTROSPECTION_')
    || message === 'HTTP_CONTEXT_CHANGED'
    || message === 'HTTP_RUNTIME_UNAVAILABLE'
  ) {
    return i18n.t(`spaces.http.graphql.errors.${message}`)
  }
  if (TRANSPORT_ERROR_CODES.has(message))
    return i18n.t(`preferences:http.transport.${message}`)
  if (message.startsWith('HTTP_OAUTH2_'))
    return formatHttpOAuth2Error(message)
  if (message.startsWith('HTTP_AWS_SIGV4_'))
    return i18n.t(`spaces.http.editor.auth.awsSigV4.errors.${message}`)
  return message
}

function setKeyLoading(key: string, active: boolean): void {
  const next = new Set(loadingKeys.value)
  if (active)
    next.add(key)
  else next.delete(key)
  loadingKeys.value = next
}

export function resetHttpGraphqlSchemas(): void {
  schemaCache.value = new Map()
  loadingKeys.value = new Set()
  errorByKey.value = {}
  explorerOpen.value = false
  fetchTokens.clear()
}

const currentKey = computed(() => {
  const url = currentDraft.value?.url.trim()
  if (!url)
    return ''
  return buildSchemaCacheKey(
    activeEnvironmentId.value,
    currentRequest.value?.folderId ?? null,
    url,
  )
})

const currentEntry = computed<GraphqlSchemaCacheEntry | null>(() => {
  if (!currentKey.value)
    return null
  return schemaCache.value.get(currentKey.value) ?? null
})

const currentSchema = computed<GraphQLSchema | null>(
  () => currentEntry.value?.schema ?? null,
)

const isFetching = computed(
  () => Boolean(currentKey.value) && loadingKeys.value.has(currentKey.value),
)

const canFetchSchema = computed(() => {
  const draft = currentDraft.value
  if (!draft?.url.trim())
    return false
  if (isCurrentRequestLoading?.value)
    return false
  if (currentRequest.value?.pendingCloudDownload)
    return false
  if (
    currentRequest.value?.runtimeState
    && currentRequest.value.runtimeState !== 'ready'
  ) {
    return false
  }
  return true
})

const introspectionError = computed<string | null>(() =>
  currentKey.value ? (errorByKey.value[currentKey.value] ?? null) : null,
)

async function fetchSchema(): Promise<GraphqlSchemaCacheEntry | null> {
  if (!canFetchSchema.value)
    return null
  const draft = currentDraft.value
  const url = draft?.url.trim()
  if (!draft || !url)
    return null

  const key = buildSchemaCacheKey(
    activeEnvironmentId.value,
    currentRequest.value?.folderId ?? null,
    url,
  )
  const token = (fetchTokens.get(key) ?? 0) + 1
  fetchTokens.set(key, token)
  setKeyLoading(key, true)
  errorByKey.value = { ...errorByKey.value, [key]: null }

  const payload: HttpGraphqlIntrospectPayload = {
    request: {
      method: draft.method,
      url: draft.url,
      headers: draft.headers.map(h => ({ ...h })),
      query: draft.query.map(q => ({ ...q })),
      bodyType: draft.bodyType,
      body: draft.body,
      formData: draft.formData.map(f => ({ ...f })),
      auth: cloneHttpAuth(draft.auth),
    },
    requestId: currentRequest.value?.id ?? null,
    environmentId: activeEnvironmentId.value,
    skipCertificateVerification: settings.skipCertificateVerification,
    transport: JSON.parse(JSON.stringify(settings.transport ?? {})),
    requestTransport: requestRuntimeDraft.value?.transport
      ? JSON.parse(JSON.stringify(requestRuntimeDraft.value.transport))
      : undefined,
  }

  try {
    const result = (await ipc.invoke(
      'spaces:http:graphql-introspect',
      payload,
    )) as HttpGraphqlIntrospectResult

    if (fetchTokens.get(key) !== token)
      return null

    if (result.ok && result.introspection) {
      const schema = buildClientSchema(result.introspection)
      const typesCount = Object.keys(schema.getTypeMap()).filter(
        name => !name.startsWith('__'),
      ).length
      const entry: GraphqlSchemaCacheEntry = {
        schema,
        introspection: result.introspection,
        fetchedAt: Date.now(),
        endpoint: url,
        typesCount,
      }
      const next = new Map(schemaCache.value)
      next.set(key, entry)
      schemaCache.value = next
      errorByKey.value = { ...errorByKey.value, [key]: null }
      return entry
    }

    if (result.error === 'GRAPHQL_INTROSPECTION_CANCELLED')
      return null

    errorByKey.value = {
      ...errorByKey.value,
      [key]: formatIntrospectionError(
        result.error ?? 'GRAPHQL_INTROSPECTION_INVALID',
      ),
    }
    return null
  }
  catch (error) {
    if (fetchTokens.get(key) !== token)
      return null
    const message = error instanceof Error ? error.message : String(error)
    errorByKey.value = {
      ...errorByKey.value,
      [key]: formatIntrospectionError(message),
    }
    return null
  }
  finally {
    if (fetchTokens.get(key) === token)
      setKeyLoading(key, false)
  }
}

function dismissError(): void {
  const key = currentKey.value
  if (!key || !errorByKey.value[key])
    return
  errorByKey.value = { ...errorByKey.value, [key]: null }
}

function clearSchema(): void {
  const key = currentKey.value
  if (!key)
    return
  fetchTokens.delete(key)
  setKeyLoading(key, false)
  if (schemaCache.value.has(key)) {
    const next = new Map(schemaCache.value)
    next.delete(key)
    schemaCache.value = next
  }
  if (errorByKey.value[key]) {
    errorByKey.value = { ...errorByKey.value, [key]: null }
  }
  explorerOpen.value = false
}

export function useHttpGraphqlSchema() {
  return {
    currentKey,
    currentEntry,
    currentSchema,
    canFetchSchema,
    isFetching,
    introspectionError,
    explorerOpen,
    fetchSchema,
    dismissError,
    clearSchema,
    resetHttpGraphqlSchemas,
  }
}
