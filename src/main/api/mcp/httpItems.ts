import { Buffer } from 'node:buffer'
import { emptyHttpRuntime } from '../../../shared/httpRuntime'
import { useHttpStorage } from '../../storage'
import { CONTENT_LIMIT } from './results'

type HttpItem = NonNullable<
  ReturnType<ReturnType<typeof useHttpStorage>['requests']['getRequestById']>
>

export function httpMetadata(
  item: Pick<
    HttpItem,
    | 'id'
    | 'name'
    | 'method'
    | 'url'
    | 'folderId'
    | 'createdAt'
    | 'updatedAt'
    | 'pendingCloudDownload'
  >,
) {
  return {
    type: 'http_request' as const,
    id: item.id,
    name: item.name,
    method: item.method,
    url: item.url,
    folderId: item.folderId,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
    pendingCloudDownload: item.pendingCloudDownload === true,
  }
}

export function searchHttpItems(query: string) {
  return useHttpStorage()
    .requests
    .getRequests({ search: query, isDeleted: 0 })
    .filter(item => !item.isDeleted && item.protocol !== 'websocket')
    .map(httpMetadata)
}

export function getHttpItem(id: number, checkContentSize = true) {
  const item = useHttpStorage().requests.getRequestById(id)
  if (!item || item.isDeleted || item.protocol === 'websocket')
    throw new Error('HTTP_REQUEST_NOT_FOUND')
  if (item.pendingCloudDownload)
    throw new Error('CLOUD_FILE_NOT_DOWNLOADED')
  if (
    checkContentSize
    && Buffer.byteLength(item.body ?? '', 'utf8')
    + Buffer.byteLength(item.description, 'utf8')
    > CONTENT_LIMIT
  ) {
    throw new Error('CONTENT_TOO_LARGE')
  }
  return { type: 'http_request' as const, ...item }
}

const PLACEHOLDER_RE = /^\{\{[^{}]+\}\}$/
const REDACTED_VALUE = '••••••••'

function redactSecretField(value: string | undefined): string | undefined {
  if (typeof value !== 'string') {
    return value
  }
  const trimmed = value.trim()
  if (!trimmed || PLACEHOLDER_RE.test(trimmed)) {
    return value
  }
  return REDACTED_VALUE
}

export function redactHttpAuth(auth: HttpItem['auth']): HttpItem['auth'] {
  if (!auth || typeof auth !== 'object') {
    return auth
  }

  return {
    ...auth,
    ...(auth.token !== undefined ? { token: redactSecretField(auth.token) } : {}),
    ...(auth.password !== undefined
      ? { password: redactSecretField(auth.password) }
      : {}),
    ...(auth.value !== undefined ? { value: redactSecretField(auth.value) } : {}),
    ...(auth.oauth2
      ? {
          oauth2: {
            ...auth.oauth2,
            ...(auth.oauth2.clientSecret !== undefined
              ? { clientSecret: redactSecretField(auth.oauth2.clientSecret) }
              : {}),
          },
        }
      : {}),
    ...(auth.awsSigV4
      ? {
          awsSigV4: {
            ...auth.awsSigV4,
            secretAccessKey:
              redactSecretField(auth.awsSigV4.secretAccessKey) ?? '',
            ...(auth.awsSigV4.sessionToken !== undefined
              ? { sessionToken: redactSecretField(auth.awsSigV4.sessionToken) }
              : {}),
          },
        }
      : {}),
  }
}

export function getRedactedHttpItem(id: number, checkContentSize = true) {
  const item = getHttpItem(id, checkContentSize)
  return { ...item, auth: redactHttpAuth(item.auth) }
}

export function mcpHttpRuntime(
  runtime: ReturnType<typeof getHttpItem>['runtime'],
) {
  const saved = runtime ?? emptyHttpRuntime()
  return {
    ...saved,
    transport: {
      ...saved.transport,
      maxResponseBytes: Math.min(
        saved.transport?.maxResponseBytes || CONTENT_LIMIT,
        CONTENT_LIMIT,
      ),
      timeoutMs: Math.min(saved.transport?.timeoutMs || 30_000, 60_000),
    },
  }
}
