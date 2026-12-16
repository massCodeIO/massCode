import type {
  HttpExecutePayload,
  HttpGraphqlIntrospectPayload,
  HttpSecretPayload,
  HttpSecretSetPayload,
} from '../../types/http'
import { ipcMain } from 'electron'
import {
  deleteEnvironmentSecretHandler,
  setEnvironmentSecretHandler,
  unprotectEnvironmentSecretHandler,
} from '../../http/environmentSecrets'
import { introspectGraphqlSchema } from '../../http/runtime/graphqlIntrospect'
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
  const activeIntrospections = new Map<number, AbortController>()
  ipcMain.handle('spaces:http:history-snapshot', (_, id: number) => {
    if (!Number.isSafeInteger(id) || id <= 0)
      return null
    return useHttpStorage().history.getSnapshot(id)
  })
  ipcMain.handle(
    'spaces:http:cancel',
    (event, options?: { mode?: 'cancel' | 'stop' }) =>
      cancelOwnedHttpExecution(
        event.sender.id,
        options?.mode === 'stop' ? 'stop' : 'cancel',
      ),
  )
  registerHttpRunnerHandlers()
  registerHttpWebSocketHandlers()
  ipcMain.handle(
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
  )

  ipcMain.handle(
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
  )

  ipcMain.handle('spaces:http:clear-session', () => {
    resetHttpSession()
    return []
  })
  ipcMain.handle(
    'spaces:http:session-names',
    () =>
      getHttpSession(
        getVaultPath(),
        useHttpStorage().environments.getActiveEnvironmentId(),
      ).names,
  )

  ipcMain.handle('spaces:http:secrets-status', () => ({
    available: isSecretsEncryptionAvailable(),
  }))

  ipcMain.handle('spaces:http:set-secret', (_, payload: HttpSecretSetPayload) =>
    setEnvironmentSecretHandler(payload))

  ipcMain.handle('spaces:http:delete-secret', (_, payload: HttpSecretPayload) =>
    deleteEnvironmentSecretHandler(payload))

  ipcMain.handle(
    'spaces:http:unprotect-secret',
    (_, payload: HttpSecretPayload) =>
      unprotectEnvironmentSecretHandler(payload),
  )

  ipcMain.handle(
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
  )
}
