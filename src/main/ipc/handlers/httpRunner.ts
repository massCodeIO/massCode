import {
  httpRunPrepareSchema,
  httpRunStartSchema,
} from '../../../shared/httpRunner'
import {
  cancelHttpRun,
  disposeHttpRun,
  getHttpRun,
  prepareHttpRun,
  startHttpRun,
} from '../../http/runtime/runner'
import { handleTrustedIpc } from '../trustedSender'

const owners = new WeakSet<Electron.WebContents>()

export function registerHttpRunnerHandlers() {
  const options = { mainWindowOnly: true } as const
  handleTrustedIpc(
    'spaces:http:run-prepare',
    (event, payload: unknown) => {
      const { folderId } = httpRunPrepareSchema.parse(payload)
      const sender = event.sender
      const ownerId = sender.id
      if (!owners.has(sender)) {
        owners.add(sender)
        sender.once('destroyed', () => disposeHttpRun(ownerId))
        sender.on(
          'did-start-navigation',
          (_event, _url, isInPlace, isMainFrame) => {
            if (isMainFrame && !isInPlace)
              disposeHttpRun(ownerId)
          },
        )
      }
      return prepareHttpRun(ownerId, folderId)
    },
    options,
  )
  handleTrustedIpc(
    'spaces:http:run-start',
    (event, payload: unknown) =>
      startHttpRun(event.sender.id, httpRunStartSchema.parse(payload)),
    options,
  )
  handleTrustedIpc(
    'spaces:http:run-status',
    (event, runId: string) => getHttpRun(event.sender.id, runId),
    options,
  )
  handleTrustedIpc(
    'spaces:http:run-cancel',
    (event, runId: string) => cancelHttpRun(event.sender.id, runId),
    options,
  )
  handleTrustedIpc(
    'spaces:http:run-dispose',
    event => disposeHttpRun(event.sender.id),
    options,
  )
}
