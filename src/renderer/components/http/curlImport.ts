import type { HttpRequestDraft } from '@/composables'
import type { HttpImportParseCurlResponse } from '@/services/api/generated'
import { i18n } from '@/electron'
import { cloneHttpAuth } from '~/shared/httpAuth'

export type ParsedCurlRequest = HttpImportParseCurlResponse['requests'][number]

export type CurlDraftSnapshot = Pick<
  HttpRequestDraft,
  | 'protocol'
  | 'method'
  | 'url'
  | 'query'
  | 'headers'
  | 'bodyType'
  | 'body'
  | 'formData'
  | 'auth'
>

export function captureCurlDraftSnapshot(
  draft: HttpRequestDraft,
): CurlDraftSnapshot {
  return {
    auth: cloneHttpAuth(draft.auth),
    body: draft.body,
    bodyType: draft.bodyType,
    formData: draft.formData.map(entry => ({ ...entry })),
    headers: draft.headers.map(entry => ({ ...entry })),
    method: draft.method,
    protocol: draft.protocol,
    query: draft.query.map(entry => ({ ...entry })),
    url: draft.url,
  }
}

export function hasMeaningfulCurlDraftContent(
  snapshot: CurlDraftSnapshot,
): boolean {
  return Boolean(
    snapshot.url.trim()
    || snapshot.query.length > 0
    || snapshot.headers.length > 0
    || snapshot.formData.length > 0
    || (snapshot.body ?? '').trim().length > 0
    || (snapshot.auth.type !== 'none' && snapshot.auth.type !== 'inherit'),
  )
}

export function restoreCurlDraftSnapshot(
  draft: HttpRequestDraft,
  snapshot: CurlDraftSnapshot,
): void {
  draft.protocol = snapshot.protocol
  draft.method = snapshot.method
  draft.headers = snapshot.headers.map(entry => ({ ...entry }))
  draft.bodyType = snapshot.bodyType
  draft.body = snapshot.body
  draft.formData = snapshot.formData.map(entry => ({ ...entry }))
  draft.auth = cloneHttpAuth(snapshot.auth)
  draft.query = []
  draft.url = snapshot.url
  draft.query = snapshot.query.map(entry => ({ ...entry }))
}

export function canApplyCurlToRequest(state: {
  hasRequest: boolean
  hasDraft: boolean
  runtimeState?: string
  pendingCloudDownload?: boolean
  isImporting: boolean
  isExecuting: boolean
  isWebSocketActive: boolean
}): boolean {
  return (
    state.hasRequest
    && state.hasDraft
    && state.runtimeState === 'ready'
    && !state.pendingCloudDownload
    && !state.isImporting
    && !state.isExecuting
    && !state.isWebSocketActive
  )
}

export function formatCurlImportToast(
  data: Pick<HttpImportParseCurlResponse, 'requests' | 'warnings'>,
): { message: string, type: 'success' | 'warning' } {
  const firstWarning = data.warnings[0]
  const moreWarningsText = data.warnings.length > 1
    ? ` ${i18n.t('spaces.http.import.moreWarnings', { count: data.warnings.length - 1 })}`
    : ''
  const warningText = firstWarning
    ? `${i18n.t(firstWarning.message, { defaultValue: firstWarning.message })}${moreWarningsText}`
    : ''

  if (data.requests.length > 1) {
    const multipleNotice = i18n.t('spaces.http.import.curlMultipleNotice', {
      count: data.requests.length,
    })
    return {
      message: warningText ? `${multipleNotice} ${warningText}` : multipleNotice,
      type: 'warning',
    }
  }

  if (warningText) {
    return {
      message: warningText,
      type: 'warning',
    }
  }

  return {
    message: i18n.t('spaces.http.import.curlApplied'),
    type: 'success',
  }
}

export function applyParsedCurlToDraft(
  draft: HttpRequestDraft,
  parsed: ParsedCurlRequest,
): void {
  draft.protocol = 'http'
  draft.method = parsed.method
  draft.headers = parsed.headers.map(entry => ({ ...entry }))
  draft.bodyType = parsed.bodyType
  draft.body = parsed.body
  draft.formData = parsed.formData.map(entry => ({ ...entry }))
  draft.auth = cloneHttpAuth(parsed.auth)
  // Clear query before setting base URL so sync watchers in useHttpRequests
  // do not retain previously disabled query entries or stale search parameters.
  draft.query = []
  draft.url = parsed.url
  draft.query = parsed.query.map(entry => ({ ...entry }))
}

export async function extractHttpImportErrorMessage(
  error: unknown,
  fallbackKey = 'spaces.http.import.error',
): Promise<string> {
  if (error && typeof error === 'object') {
    const apiError = error as {
      error?: { message?: unknown }
      response?: Response
    }
    if (
      typeof apiError.error?.message === 'string'
      && apiError.error.message
    ) {
      return i18n.t(apiError.error.message, {
        defaultValue: apiError.error.message,
      })
    }
    if (apiError.response) {
      try {
        const data = (await apiError.response.clone().json()) as {
          message?: unknown
        }
        if (typeof data?.message === 'string' && data.message) {
          return i18n.t(data.message, { defaultValue: data.message })
        }
      }
      catch {
        // Fall back to Error.message below.
      }
    }
  }

  if (error instanceof Error && error.message) {
    return i18n.t(error.message, { defaultValue: error.message })
  }

  return i18n.t(fallbackKey)
}
