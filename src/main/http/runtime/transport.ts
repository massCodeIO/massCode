import type { Dispatcher } from 'undici'
import type { HttpTransport } from '../../../shared/httpTransport'
import { captureDispatcherFactory } from '../devtools/network'
import { createHttpDispatcher, requestWithRedirects } from './transportCore'

export { requestWithRedirects }

const dispatchers = new Map<string, Dispatcher>()

export function getHttpDispatcher(settings: HttpTransport) {
  const version = settings.protocolVersion ?? 'http1'
  const insecure = settings.skipCertificateVerification === true
  const key = `${version}:${insecure}`
  let agent = dispatchers.get(key)
  if (!agent) {
    agent = createHttpDispatcher(settings, captureDispatcherFactory)
    dispatchers.set(key, agent)
  }
  return agent
}
