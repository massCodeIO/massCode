import type { WebContents } from 'electron'
import type { HttpHistorySnapshot } from '../../../shared/httpHistory'
import type { HttpSseStreamUpdate } from '../../../shared/httpSse'
import type { HttpExecutePayload } from '../../types/http'
import { executeHttpRequest } from './execute'
import { beginHttpExecution, finishHttpExecution } from './session'

interface OwnedExecutionEntry {
  controller: AbortController
  stopStream?: () => void
}

const executions = new Map<number, OwnedExecutionEntry>()
export function cancelOwnedHttpExecution(
  ownerId: number,
  mode: 'cancel' | 'stop' = 'cancel',
) {
  const entry = executions.get(ownerId)
  if (!entry)
    return
  if (mode === 'stop' && entry.stopStream) {
    entry.stopStream()
    return
  }
  entry.controller.abort()
}
export async function executeOwnedHttpRequest(
  owner: WebContents,
  payload: HttpExecutePayload,
  signal?: AbortSignal,
  onSnapshot?: (snapshot: HttpHistorySnapshot) => void,
  onSse?: (update: HttpSseStreamUpdate) => void,
) {
  if (!beginHttpExecution())
    throw new Error('HTTP_REQUEST_RUNNING')
  const controller = new AbortController()
  const abort = () => controller.abort()
  const navigation = (
    _event: unknown,
    _url: string,
    inPlace: boolean,
    mainFrame: boolean,
  ) => {
    if (mainFrame && !inPlace)
      abort()
  }
  executions.set(owner.id, { controller })
  owner.once('destroyed', abort)
  owner.on('did-start-navigation', navigation)
  try {
    return await executeHttpRequest(
      payload,
      undefined,
      signal ? AbortSignal.any([signal, controller.signal]) : controller.signal,
      onSnapshot,
      onSse
        ? {
            onSse,
            onStreamReady: (stop) => {
              const entry = executions.get(owner.id)
              if (entry)
                entry.stopStream = stop
            },
          }
        : undefined,
    )
  }
  finally {
    owner.removeListener('destroyed', abort)
    owner.removeListener('did-start-navigation', navigation)
    executions.delete(owner.id)
    finishHttpExecution()
  }
}
