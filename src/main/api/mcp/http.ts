import type { McpServer } from '@modelcontextprotocol/server'
import type { HttpFoldersStorage } from '../../storage/contracts'
import { Buffer } from 'node:buffer'
import { z } from 'zod'
import { getEntryNameValidationIssue } from '../../../shared/entryNameValidation'
import {
  beginHttpExecution,
  finishHttpExecution,
} from '../../http/runtime/session'
import {
  BLOCKED_METADATA_HOST_ERROR,
  isBlockedMetadataAddress,
  isBlockedMetadataUrl,
} from '../../http/runtime/transportCore'
import { getEnvironmentSecrets } from '../../http/secrets'
import { useHttpStorage } from '../../storage'
import { PartialCreateError } from '../../storage/partialCreateError'
import { getHttpItem, httpMetadata, mcpHttpRuntime } from './httpItems'
import { registerHttpSavedTools } from './httpSaved'
import {
  CONTENT_LIMIT,
  failure,
  notifyStorageSynced,
  result,
  safely,
  storageFailure,
} from './results'
import { invalidNameFailure } from './vaultItems'

export { getHttpItem, httpMetadata, searchHttpItems } from './httpItems'

const entrySchema = z.object({
  key: z.string(),
  value: z.string(),
  enabled: z.boolean().optional(),
  description: z.string().optional(),
})
const createSchema = {
  name: z.string().trim().min(1).max(255),
  folderId: z
    .number()
    .int()
    .positive()
    .max(Number.MAX_SAFE_INTEGER)
    .nullable()
    .default(null),
  method: z
    .enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'])
    .default('GET'),
  url: z.string().trim().min(1),
  headers: z.array(entrySchema).default([]),
  query: z.array(entrySchema).default([]),
  bodyType: z
    .enum(['none', 'json', 'graphql', 'text', 'form-urlencoded'])
    .default('none'),
  body: z.string().nullable().default(null),
  description: z.string().default(''),
}

type HttpCollection = Pick<
  ReturnType<HttpFoldersStorage['getFoldersTree']>[number],
  'id' | 'name' | 'parentId'
> & { children: HttpCollection[] }

function httpCollectionMetadata(
  folder: ReturnType<HttpFoldersStorage['getFoldersTree']>[number],
): HttpCollection {
  return {
    id: folder.id,
    name: folder.name,
    parentId: folder.parentId,
    children: folder.children.map(httpCollectionMetadata),
  }
}

function isBlockedInitialMetadataUrl(rawUrl: string): boolean {
  if (!rawUrl.includes('{{')) {
    return isBlockedMetadataUrl(rawUrl)
  }
  try {
    return isBlockedMetadataAddress(new URL(rawUrl).hostname)
  }
  catch {
    return false
  }
}

function getActiveEnvironmentSecretValues(environmentId: number | null): string[] {
  if (environmentId == null) {
    return []
  }

  try {
    const env = useHttpStorage()
      .environments
      .getEnvironments()
      .find(item => item.id === environmentId)
    if (!env) {
      return []
    }
    const secrets = getEnvironmentSecrets(env.secretStorageId ?? String(env.id))
    return Object.values(secrets).filter(
      value => typeof value === 'string' && value.length >= 4,
    )
  }
  catch {
    return []
  }
}

function redactSecretValues(text: string, secretValues: string[]): string {
  let output = text
  for (const secret of secretValues) {
    if (output.includes(secret)) {
      output = output.replaceAll(secret, '••••••••')
    }
    const encoded = encodeURIComponent(secret)
    if (encoded !== secret && output.includes(encoded)) {
      output = output.replaceAll(encoded, '••••••••')
    }
  }
  return output
}

function redactResponseSecrets<
  T extends { body?: unknown, headers?: Record<string, string | string[]> | Array<{ key: string, value: string }> },
>(response: T, secretValues: string[]): T {
  if (!secretValues.length) {
    return response
  }

  const next = { ...response }
  if (typeof next.body === 'string') {
    next.body = redactSecretValues(next.body, secretValues)
  }
  if (Array.isArray(next.headers)) {
    next.headers = next.headers.map(entry => ({
      ...entry,
      value:
        typeof entry.value === 'string'
          ? redactSecretValues(entry.value, secretValues)
          : entry.value,
    }))
  }
  else if (next.headers && typeof next.headers === 'object') {
    const headers: Record<string, string | string[]> = {}
    for (const [key, value] of Object.entries(next.headers)) {
      headers[key] = Array.isArray(value)
        ? value.map(item => redactSecretValues(item, secretValues))
        : typeof value === 'string'
          ? redactSecretValues(value, secretValues)
          : value
    }
    next.headers = headers
  }
  return next
}

export function registerHttpTools(server: McpServer) {
  registerHttpSavedTools(server)
  server.registerTool(
    'list_http_collections',
    {
      description:
        'List HTTP collections and nested folders as a tree of id, name, parentId and children. Excludes configuration, secrets, requests and the virtual Inbox group. Use a returned ID as folderId in create_http_request.',
      inputSchema: {},
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    () =>
      safely(() =>
        useHttpStorage().folders.getFoldersTree().map(httpCollectionMetadata),
      ),
  )

  server.registerTool(
    'list_http_requests',
    {
      description:
        'List saved HTTP request metadata without sending requests. Omit folderId for all HTTP requests; pass null for Inbox, or a collection/folder ID for its direct requests only (not nested folders). Excludes WebSocket requests. status selects active requests (default) or Trash; use status trash to find request IDs for restore_item. Sorted by updatedAt descending, then ID ascending. Supports offset and limit (default 20, maximum 100); returns items, hasMore and nextOffset. Use get_item for full content.',
      inputSchema: {
        folderId: z
          .number()
          .int()
          .positive()
          .max(Number.MAX_SAFE_INTEGER)
          .nullable()
          .optional(),
        status: z.enum(['active', 'trash']).default('active'),
        offset: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).default(0),
        limit: z.number().int().min(1).max(100).default(20),
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    ({ folderId, status, offset, limit }) =>
      safely(() => {
        const isDeleted = status === 'trash' ? 1 : 0
        const items = useHttpStorage()
          .requests
          .getRequests({
            isDeleted,
            ...(folderId != null && { folderId }),
          })
          // Inbox фильтруем здесь: isInbox в storage отбрасывает корзину.
          .filter(
            item =>
              item.isDeleted === isDeleted
              && item.protocol !== 'websocket'
              && (folderId !== null || item.folderId === null),
          )
          .sort((a, b) => b.updatedAt - a.updatedAt || a.id - b.id)
        const page = items.slice(offset, offset + limit).map(httpMetadata)
        const hasMore = offset + page.length < items.length
        return {
          items: page,
          hasMore,
          nextOffset: hasMore ? offset + page.length : null,
        }
      }, 'HTTP request list JSON exceeds the 2 MiB limit. Reduce limit and retry; a single oversized item cannot be returned.'),
  )

  server.registerTool(
    'create_http_collection',
    {
      description:
        'Create a top-level HTTP collection. Use the returned ID as folderId in create_http_request to add requests to it.',
      inputSchema: { name: z.string().trim().min(1).max(255) },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    ({ name }) => {
      const issue = getEntryNameValidationIssue(name)
      if (issue)
        return invalidNameFailure(issue)
      try {
        const { id } = useHttpStorage().folders.createFolder({
          name,
          parentId: null,
        })
        notifyStorageSynced()
        return result({ type: 'http_collection', id })
      }
      catch (error) {
        return storageFailure(error)
      }
    },
  )

  server.registerTool(
    'create_http_request',
    {
      description:
        'Save an HTTP request without sending it. Provide folderId for a root HTTP collection or nested folder; omit it or pass null to save without a collection (Inbox). Requests in a collection inherit its authorization. Supports text bodies, headers, query parameters and {{variables}}. Body plus description is limited to 256 KiB UTF-8. On PARTIAL_CREATE inspect the returned ID; do not retry creation.',
      inputSchema: createSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    (input) => {
      const issue = getEntryNameValidationIssue(input.name)
      if (issue)
        return invalidNameFailure(issue)
      if (
        Buffer.byteLength(input.body ?? '', 'utf8')
        + Buffer.byteLength(input.description, 'utf8')
        > CONTENT_LIMIT
      ) {
        return failure(
          'CONTENT_TOO_LARGE',
          'Body plus description exceeds the 256 KiB limit.',
        )
      }
      let id: number | undefined
      try {
        const { requests } = useHttpStorage()
        id = requests.createRequest({
          name: input.name,
          method: input.method,
          url: input.url,
          folderId: input.folderId,
          protocol: 'http',
        }).id
        const update = requests.updateRequest(id, {
          headers: input.headers,
          query: input.query,
          bodyType: input.bodyType,
          body: input.body,
          description: input.description,
        })
        if (update.invalidInput || update.notFound)
          throw new Error('STORAGE_ERROR')
        return result({ type: 'http_request', id })
      }
      catch (error) {
        if (error instanceof PartialCreateError)
          id = error.itemId
        return id === undefined
          ? storageFailure(error)
          : failure(
              'PARTIAL_CREATE',
              'The request was created, but saving did not complete. Inspect this ID; do not retry creation automatically.',
              false,
              { type: 'http_request', id },
            )
      }
      finally {
        if (id !== undefined)
          notifyStorageSynced()
      }
    },
  )

  server.registerTool(
    'execute_http_request',
    {
      description:
        'Send a saved HTTP request by ID using the active massCode environment, collection configuration, cookies, protected secrets and trusted scripts. Can change remote data and local HTTP session/history. Requires user intent to send this request. Does not grant script trust or upload local files. Response body is capped at 256 KiB; execution at 60 seconds. Never retry automatically after an uncertain outcome.',
      inputSchema: {
        id: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: true,
      },
    },
    async ({ id }, ctx) => {
      const { executeHttpRequest } = await import('../../http/runtime/execute')
      if (!beginHttpExecution()) {
        return failure(
          'HTTP_REQUEST_RUNNING',
          'Another HTTP request or collection run is in progress.',
        )
      }
      try {
        const item = getHttpItem(id)
        if (item.runtimeState !== 'ready') {
          return failure(
            'HTTP_RUNTIME_UNAVAILABLE',
            'Open this request in massCode and resolve its runtime configuration before sending.',
          )
        }
        if (
          item.bodyType === 'binary'
          || (item.bodyType === 'multipart'
            && item.formData.some(
              entry => entry.type === 'file' && entry.enabled !== false,
            ))
        ) {
          return failure(
            'FILE_UPLOAD_UNSUPPORTED',
            'Send requests that upload local files from the massCode app.',
          )
        }
        if (isBlockedInitialMetadataUrl(item.url)) {
          return failure(
            BLOCKED_METADATA_HOST_ERROR,
            'Requests to cloud metadata endpoints are blocked.',
          )
        }
        const environmentId
          = useHttpStorage().environments.getActiveEnvironmentId()
        const secretValues = getActiveEnvironmentSecretValues(environmentId)
        const runtime = mcpHttpRuntime(item.runtime)
        const controller = new AbortController()
        const abort = () => controller.abort()
        ctx.mcpReq.signal.addEventListener('abort', abort, { once: true })
        if (ctx.mcpReq.signal.aborted)
          abort()
        const timer = setTimeout(abort, 60_000)
        try {
          const response = await executeHttpRequest(
            {
              request: item,
              requestId: id,
              environmentId,
              runtime,
              blockMetadataHosts: true,
            },
            undefined,
            controller.signal,
          )
          if (response.error === BLOCKED_METADATA_HOST_ERROR) {
            return failure(
              BLOCKED_METADATA_HOST_ERROR,
              'Requests to cloud metadata endpoints are blocked.',
            )
          }
          const sanitizedResponse = redactResponseSecrets(
            response,
            secretValues,
          )
          const output = result(
            {
              type: 'http_request',
              id,
              ...sanitizedResponse,
              historyId: sanitizedResponse.historyId ?? null,
            },
            'The request was sent, but the result exceeds 2 MiB. Inspect HTTP history in massCode; do not resend automatically.',
          )
          if (response.error || response.discarded)
            output.isError = true
          return output
        }
        catch {
          return failure(
            'HTTP_EXECUTION_FAILED',
            'Execution did not complete normally. The server may have processed the request. Inspect HTTP history; do not resend automatically.',
            false,
            { type: 'http_request', id },
          )
        }
        finally {
          clearTimeout(timer)
          ctx.mcpReq.signal.removeEventListener('abort', abort)
        }
      }
      catch (error) {
        return storageFailure(error)
      }
      finally {
        finishHttpExecution()
      }
    },
  )
}
