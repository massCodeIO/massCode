import type { Dispatcher } from 'undici'
import type { RuntimeHttpTransport } from './transportCore'
import { captureDispatcherFactory } from '../devtools/network'
import { createHttpDispatcher, requestWithRedirects } from './transportCore'

export { requestWithRedirects }

const dispatchers = new Map<string, Dispatcher>()

export function getHttpDispatcher(settings: RuntimeHttpTransport) {
  const version = settings.protocolVersion ?? 'http1'
  const insecure = settings.skipCertificateVerification === true
  const blockMetadata = settings.blockMetadataHosts === true
  const key = `${version}:${insecure}:${blockMetadata}`
  let agent = dispatchers.get(key)
  if (!agent) {
    agent = createHttpDispatcher(settings, captureDispatcherFactory)
    dispatchers.set(key, agent)
  }
  return agent
}
