import type {
  HttpExecutePayload,
  HttpGraphqlIntrospectPayload,
  HttpOAuth2StatusPayload,
  HttpOAuth2TokenRequestPayload,
  HttpSecretPayload,
  HttpSecretSetPayload,
} from '../../types/http'
import {
  deleteEnvironmentSecretHandler,
  setEnvironmentSecretHandler,
  unprotectEnvironmentSecretHandler,
} from '../../http/environmentSecrets'
import { introspectGraphqlSchema } from '../../http/runtime/graphqlIntrospect'
import {
  clearOAuth2Token,
  getOAuth2TokenStatus,
  requestOAuth2Token,
} from '../../http/runtime/oauth2'
import {
  cancelOwnedHttpExecution,
  executeOwnedHttpRequest,
} from '../../http/runtime/ownedExecution'
import { getHttpSession, resetHttpSession } from '../../http/runtime/session'
import {
  isSecretsEncryptionAvailable,
  revealEnvironmentSecret,
} from '../../http/secrets'
import { useHttpStorage } from '../../storage'
import { getVaultPath } from '../../storage/providers/markdown/runtime/paths'
import { handleTrustedIpc } from '../trustedSender'
import { registerHttpRunnerHandlers } from './httpRunner'
import { registerHttpWebSocketHandlers } from './httpWebSocket'

export {
  applyAuth,
  buildBody,
  formatHttpRequestError,
  interpolate,
  resolveEnvironment,
} from '../../http/runtime/execute'

export function registerHttpHandlers(): void {
  const mainOnly = { mainWindowOnly: true } as const
  const activeIntrospections = new Map<number, AbortController>()
  const activeOAuth2Flows = new Map<number, AbortController>()
  handleTrustedIpc(
    'spaces:http:history-snapshot',
    (_, id: number) => {
      if (!Number.isSafeInteger(id) || id <= 0)
        return null
      return useHttpStorage().history.getSnapshot(id)
    },
    mainOnly,
  )
  handleTrustedIpc(
    'spaces:http:cancel',
    (event, options?: { mode?: 'cancel' | 'stop' }) =>
      cancelOwnedHttpExecution(
        event.sender.id,
        options?.mode === 'stop' ? 'stop' : 'cancel',
      ),
    mainOnly,
  )
  registerHttpRunnerHandlers()
  registerHttpWebSocketHandlers()
  handleTrustedIpc(
    'spaces:http:execute',
    async (event, payload: HttpExecutePayload) => {
      return executeOwnedHttpRequest(
        event.sender,
        payload,
        undefined,
        undefined,
        (update) => {
          if (!event.sender.isDestroyed())
            event.sender.send('spaces:http:sse-event', update)
        },
      )
    },
    mainOnly,
  )

  handleTrustedIpc(
    'spaces:http:graphql-introspect',
    async (event, payload: HttpGraphqlIntrospectPayload) => {
      const senderId = event.sender.id
      activeIntrospections.get(senderId)?.abort()
      const controller = new AbortController()
      activeIntrospections.set(senderId, controller)
      const onDestroyed = () => {
        if (activeIntrospections.get(senderId) === controller) {
          controller.abort()
          activeIntrospections.delete(senderId)
        }
      }
      event.sender.once('destroyed', onDestroyed)
      try {
        return await introspectGraphqlSchema(payload, controller.signal)
      }
      finally {
        if (typeof event.sender.removeListener === 'function')
          event.sender.removeListener('destroyed', onDestroyed)
        if (activeIntrospections.get(senderId) === controller)
          activeIntrospections.delete(senderId)
      }
    },
    mainOnly,
  )

  handleTrustedIpc(
    'spaces:http:clear-session',
    () => {
      resetHttpSession()
      return []
    },
    mainOnly,
  )
  handleTrustedIpc(
    'spaces:http:session-names',
    () =>
      getHttpSession(
        getVaultPath(),
        useHttpStorage().environments.getActiveEnvironmentId(),
      ).names,
    mainOnly,
  )

  handleTrustedIpc(
    'spaces:http:oauth2-fetch',
    async (event, payload: HttpOAuth2TokenRequestPayload) => {
      const senderId = event.sender.id
      activeOAuth2Flows.get(senderId)?.abort()
      const controller = new AbortController()
      activeOAuth2Flows.set(senderId, controller)
      const onDestroyed = () => {
        if (activeOAuth2Flows.get(senderId) === controller) {
          controller.abort()
          activeOAuth2Flows.delete(senderId)
        }
      }
      event.sender.once('destroyed', onDestroyed)
      try {
        return await requestOAuth2Token(payload, controller.signal)
      }
      finally {
        if (typeof event.sender.removeListener === 'function')
          event.sender.removeListener('destroyed', onDestroyed)
        if (activeOAuth2Flows.get(senderId) === controller)
          activeOAuth2Flows.delete(senderId)
      }
    },
    mainOnly,
  )

  handleTrustedIpc(
    'spaces:http:oauth2-cancel',
    (event) => {
      const senderId = event.sender.id
      const controller = activeOAuth2Flows.get(senderId)
      if (!controller)
        return false
      controller.abort()
      activeOAuth2Flows.delete(senderId)
      return true
    },
    mainOnly,
  )

  handleTrustedIpc(
    'spaces:http:oauth2-status',
    (_, payload: HttpOAuth2StatusPayload) =>
      getOAuth2TokenStatus(
        getVaultPath(),
        payload.environmentId,
        payload.tokenVariable,
        { requestId: payload.requestId, folderId: payload.folderId },
      ),
    mainOnly,
  )

  handleTrustedIpc(
    'spaces:http:oauth2-clear',
    (_, payload: HttpOAuth2StatusPayload) =>
      clearOAuth2Token(
        getVaultPath(),
        payload.environmentId,
        payload.tokenVariable,
        { requestId: payload.requestId, folderId: payload.folderId },
      ),
    mainOnly,
  )

  handleTrustedIpc(
    'spaces:http:secrets-status',
    () => ({
      available: isSecretsEncryptionAvailable(),
    }),
    mainOnly,
  )

  handleTrustedIpc(
    'spaces:http:set-secret',
    (_, payload: HttpSecretSetPayload) => setEnvironmentSecretHandler(payload),
    mainOnly,
  )

  handleTrustedIpc(
    'spaces:http:delete-secret',
    (_, payload: HttpSecretPayload) => deleteEnvironmentSecretHandler(payload),
    mainOnly,
  )

  handleTrustedIpc(
    'spaces:http:unprotect-secret',
    (_, payload: HttpSecretPayload) =>
      unprotectEnvironmentSecretHandler(payload),
    mainOnly,
  )

  handleTrustedIpc(
    'spaces:http:reveal-secret',
    (_, payload: HttpSecretPayload) => {
      const env = useHttpStorage()
        .environments
        .getEnvironments()
        .find(item => item.id === payload.environmentId)
      return env
        ? revealEnvironmentSecret(
            env.secretStorageId ?? String(env.id),
            payload.key.trim(),
          )
        : null
    },
    mainOnly,
  )
}
