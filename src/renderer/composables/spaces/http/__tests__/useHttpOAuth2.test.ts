import type {
  HttpOAuth2ClearResult,
  HttpOAuth2TokenResult,
  HttpOAuth2TokenStatus,
} from '~/main/types/http'
import { describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { createDefaultHttpOAuth2Config } from '~/shared/httpAuth'

Object.assign(globalThis, { ref })

async function setup() {
  vi.resetModules()
  const activeEnvironmentId = ref<number | null>(1)
  const invoke = vi.fn<(channel: string, payload: unknown) => Promise<unknown>>()
  const refreshHttpSessionNames = vi.fn(async () => {})
  const sonner = vi.fn()

  vi.doMock('../useHttpEnvironments', () => ({
    useHttpEnvironments: () => ({ activeEnvironmentId }),
  }))
  vi.doMock('../useHttpSettings', () => ({
    useHttpSettings: () => ({
      settings: { skipCertificateVerification: true },
    }),
  }))
  vi.doMock('../useHttpSession', () => ({
    useHttpSession: () => ({ refreshHttpSessionNames }),
  }))
  vi.doMock('@/composables/useSonner', () => ({
    useSonner: () => ({ sonner }),
  }))
  vi.doMock('@/electron', () => ({
    ipc: { invoke },
    i18n: { t: (key: string) => key },
  }))

  const mod = await import('../useHttpOAuth2')
  return {
    ...mod,
    activeEnvironmentId,
    invoke,
    refreshHttpSessionNames,
    sonner,
  }
}

describe('useHttpOAuth2', () => {
  it('fetches, refreshes, clears token and passes scope + settings', async () => {
    const ctx = await setup()
    const oauth2 = ctx.useHttpOAuth2()
    const readyStatus: HttpOAuth2TokenStatus = {
      hasToken: true,
      hasRefreshToken: true,
      tokenVariable: 'oauth2_access_token',
      expiresAt: Date.now() + 60_000,
      expired: false,
    }
    ctx.invoke.mockResolvedValueOnce({
      ok: true,
      status: readyStatus,
    } satisfies HttpOAuth2TokenResult)

    const ok = await oauth2.fetchToken(createDefaultHttpOAuth2Config(), {
      requestId: 12,
    })
    expect(ok).toBe(true)
    expect(oauth2.status.value).toEqual(readyStatus)
    expect(ctx.refreshHttpSessionNames).toHaveBeenCalledTimes(1)
    expect(ctx.sonner).toHaveBeenCalledWith({
      message: 'spaces.http.editor.auth.oauth2.tokenReady',
      type: 'success',
    })
    expect(ctx.invoke).toHaveBeenCalledWith(
      'spaces:http:oauth2-fetch',
      expect.objectContaining({
        environmentId: 1,
        requestId: 12,
        skipCertificateVerification: true,
      }),
    )

    const clearedStatus: HttpOAuth2TokenStatus = {
      hasToken: false,
      hasRefreshToken: false,
      tokenVariable: 'oauth2_access_token',
      expired: false,
    }
    ctx.invoke.mockResolvedValueOnce({
      ok: true,
      status: clearedStatus,
    } satisfies HttpOAuth2ClearResult)
    await oauth2.clearToken('oauth2_access_token', { folderId: 5 })
    expect(oauth2.status.value).toEqual(clearedStatus)
    expect(ctx.invoke).toHaveBeenLastCalledWith('spaces:http:oauth2-clear', {
      environmentId: 1,
      tokenVariable: 'oauth2_access_token',
      requestId: null,
      folderId: 5,
    })
  })

  it('suppresses error toasts for cancelled and context-changed flows and resets on resetHttpOAuth2State', async () => {
    const ctx = await setup()
    const oauth2 = ctx.useHttpOAuth2()

    ctx.invoke.mockResolvedValueOnce({
      ok: false,
      error: 'HTTP_OAUTH2_CONTEXT_CHANGED',
    } satisfies HttpOAuth2TokenResult)
    ctx.invoke.mockResolvedValueOnce({
      hasToken: false,
      hasRefreshToken: false,
      tokenVariable: 'oauth2_access_token',
      expired: false,
    } satisfies HttpOAuth2TokenStatus)

    await oauth2.fetchToken(createDefaultHttpOAuth2Config())
    expect(oauth2.lastError.value).toBeNull()
    expect(ctx.sonner).not.toHaveBeenCalled()

    let resolveFetch!: (val: HttpOAuth2TokenResult) => void
    ctx.invoke.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveFetch = resolve
        }),
    )
    ctx.invoke.mockResolvedValueOnce(true)

    const inFlight = oauth2.fetchToken(createDefaultHttpOAuth2Config())
    expect(oauth2.isFetching.value).toBe(true)
    ctx.resetHttpOAuth2State()
    expect(oauth2.isFetching.value).toBe(false)
    expect(ctx.invoke).toHaveBeenCalledWith('spaces:http:oauth2-cancel', null)

    resolveFetch({ ok: false, error: 'HTTP_OAUTH2_FAILED' })
    expect(await inFlight).toBe(false)
    expect(oauth2.lastError.value).toBeNull()
  })
})
