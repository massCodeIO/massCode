import type { HttpRequestDraft } from '@/composables'
import type { HttpImportParseCurlResponse } from '@/services/api/generated'
import { i18n } from '@/electron'

export type ParsedCurlRequest = HttpImportParseCurlResponse['requests'][number]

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
  draft.auth = { ...parsed.auth }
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
