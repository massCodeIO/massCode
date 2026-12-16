import type {
  HttpOAuth2ClearResult,
  HttpOAuth2Config,
  HttpOAuth2TokenRequestPayload,
  HttpOAuth2TokenResult,
  HttpOAuth2TokenStatus,
} from '~/main/types/http'
import { useSonner } from '@/composables/useSonner'
import { i18n, ipc } from '@/electron'
import { DEFAULT_OAUTH2_TOKEN_VARIABLE } from '~/shared/httpAuth'
import { useHttpEnvironments } from './useHttpEnvironments'
import { useHttpSession } from './useHttpSession'
import { useHttpSettings } from './useHttpSettings'

export function formatHttpOAuth2Error(code: string): string {
  if (!code.startsWith('HTTP_OAUTH2_'))
    return code
  const key = `spaces.http.editor.auth.oauth2.errors.${code}`
  const translated = i18n.t(key)
  return translated === key ? code : translated
}

const isFetching = ref(false)
const status = ref<HttpOAuth2TokenStatus>({
  hasToken: false,
  hasRefreshToken: false,
  tokenVariable: DEFAULT_OAUTH2_TOKEN_VARIABLE,
  expired: false,
})
const lastError = ref<string | null>(null)
let statusToken = 0
let fetchEpoch = 0

export function clearHttpOAuth2Error(): void {
  lastError.value = null
}

export function resetHttpOAuth2State(): void {
  statusToken += 1
  fetchEpoch += 1
  lastError.value = null
  status.value = {
    hasToken: false,
    hasRefreshToken: false,
    tokenVariable: DEFAULT_OAUTH2_TOKEN_VARIABLE,
    expired: false,
  }
  if (isFetching.value) {
    isFetching.value = false
    void Promise.resolve(ipc.invoke('spaces:http:oauth2-cancel', null)).catch(
      () => {},
    )
  }
}

export function useHttpOAuth2() {
  const { activeEnvironmentId } = useHttpEnvironments()
  const { settings } = useHttpSettings()
  const { refreshHttpSessionNames } = useHttpSession()
  const { sonner } = useSonner()

  async function refreshStatus(
    tokenVariable?: string,
    scope?: { requestId?: number | null, folderId?: number | null },
  ): Promise<void> {
    const token = ++statusToken
    try {
      const next = (await ipc.invoke('spaces:http:oauth2-status', {
        environmentId: activeEnvironmentId.value,
        tokenVariable,
        requestId: scope?.requestId ?? null,
        folderId: scope?.folderId ?? null,
      })) as HttpOAuth2TokenStatus
      if (token === statusToken)
        status.value = next
    }
    catch {
      if (token === statusToken) {
        status.value = {
          hasToken: false,
          hasRefreshToken: false,
          tokenVariable: tokenVariable || DEFAULT_OAUTH2_TOKEN_VARIABLE,
          expired: false,
        }
      }
    }
  }

  async function runTokenAction(
    config: HttpOAuth2Config,
    options: { requestId?: number | null, folderId?: number | null, refresh?: boolean } = {},
  ): Promise<boolean> {
    if (isFetching.value)
      return false
    const epoch = ++fetchEpoch
    isFetching.value = true
    lastError.value = null
    try {
      const payload: HttpOAuth2TokenRequestPayload = {
        oauth2: JSON.parse(JSON.stringify(config)),
        environmentId: activeEnvironmentId.value,
        requestId: options.requestId ?? null,
        folderId: options.folderId ?? null,
        refresh: options.refresh,
        skipCertificateVerification: settings.skipCertificateVerification,
      }
      const result = (await ipc.invoke(
        'spaces:http:oauth2-fetch',
        payload,
      )) as HttpOAuth2TokenResult

      if (epoch !== fetchEpoch)
        return false

      if (!result.ok) {
        const silent
          = result.error === 'HTTP_OAUTH2_CANCELLED'
            || result.error === 'HTTP_OAUTH2_CONTEXT_CHANGED'
        const message = formatHttpOAuth2Error(
          result.error ?? 'HTTP_OAUTH2_FAILED',
        )
        lastError.value = silent ? null : message
        if (!silent) {
          sonner({ message, type: 'error' })
        }
        await refreshStatus(config.tokenVariable, options)
        return false
      }

      if (result.status)
        status.value = result.status
      await refreshHttpSessionNames()
      sonner({
        message: i18n.t('spaces.http.editor.auth.oauth2.tokenReady'),
        type: 'success',
      })
      return true
    }
    catch (error) {
      if (epoch !== fetchEpoch)
        return false
      const message = formatHttpOAuth2Error(
        error instanceof Error ? error.message : String(error),
      )
      lastError.value = message
      sonner({ message, type: 'error' })
      return false
    }
    finally {
      if (epoch === fetchEpoch)
        isFetching.value = false
    }
  }

  async function cancelFetch(): Promise<void> {
    if (!isFetching.value)
      return
    await ipc.invoke('spaces:http:oauth2-cancel', null)
  }

  async function clearToken(
    tokenVariable?: string,
    scope?: { requestId?: number | null, folderId?: number | null },
  ): Promise<void> {
    lastError.value = null
    const result = (await ipc.invoke('spaces:http:oauth2-clear', {
      environmentId: activeEnvironmentId.value,
      tokenVariable,
      requestId: scope?.requestId ?? null,
      folderId: scope?.folderId ?? null,
    })) as HttpOAuth2ClearResult
    status.value = result.status
    await refreshHttpSessionNames()
    sonner({
      message: i18n.t('spaces.http.editor.auth.oauth2.tokenCleared'),
      type: 'success',
    })
  }

  return {
    isFetching,
    status,
    lastError,
    clearError: clearHttpOAuth2Error,
    refreshStatus,
    fetchToken: (
      config: HttpOAuth2Config,
      options?: { requestId?: number | null, folderId?: number | null },
    ) => runTokenAction(config, options),
    refreshToken: (
      config: HttpOAuth2Config,
      options?: { requestId?: number | null, folderId?: number | null },
    ) => runTokenAction(config, { ...options, refresh: true }),
    cancelFetch,
    clearToken,
  }
}
