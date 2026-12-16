import type { HttpAwsSigV4Config, HttpOAuth2Config } from '../main/types/http'
import type { HttpRuntime } from './httpRuntime'
import { z } from 'zod'
import {
  httpAwsSigV4ConfigSchema,
  httpOAuth2ConfigSchema,
} from './httpAuth'
import { emptyHttpRuntime, httpRuntimeSchema } from './httpRuntime'

const entry = z.object({
  key: z.string().max(8192),
  value: z.string().max(32768),
  description: z.string().optional(),
  enabled: z.boolean().optional(),
})
export const httpCollectionSchema = z
  .object({
    postResponseOrder: z.enum(['parent-first', 'child-first']).optional(),
    documentation: z.string().max(1048576),
    version: z.string().max(256),
    headers: z.array(entry).max(1000),
    variables: z
      .array(entry)
      .max(1000)
      .superRefine((entries, ctx) => {
        const names = new Set<string>()
        entries.forEach((entry, index) => {
          if (entry.enabled === false)
            return
          if (
            !/^(?!__proto__$|constructor$|prototype$)[\w.-]{1,128}$/u.test(
              entry.key,
            )
            || names.has(entry.key)
          ) {
            ctx.addIssue({
              code: 'custom',
              path: [index, 'key'],
              message: 'variableName',
            })
          }
          names.add(entry.key)
        })
      }),
    auth: z.object({
      type: z.enum([
        'none',
        'inherit',
        'bearer',
        'basic',
        'apikey',
        'oauth2',
        'awssigv4',
      ]),
      key: z.string().optional(),
      value: z.string().optional(),
      in: z.enum(['header', 'query']).optional(),
      token: z.string().optional(),
      username: z.string().optional(),
      password: z.string().optional(),
      oauth2: httpOAuth2ConfigSchema.optional(),
      awsSigV4: httpAwsSigV4ConfigSchema.optional(),
    }),
    runtime: httpRuntimeSchema,
  })
  .strict()
export type HttpCollectionConfig = z.infer<typeof httpCollectionSchema>
export function emptyHttpCollection(): HttpCollectionConfig {
  return {
    documentation: '',
    version: '',
    headers: [],
    variables: [],
    auth: { type: 'none' },
    runtime: emptyHttpRuntime(),
  }
}

interface CollectionFolder {
  id: number
  parentId: number | null
  collectionConfig?: unknown
  collectionConfigState?: string
}
export function httpFolderChain<T extends CollectionFolder>(
  folders: T[],
  folderId: number | null | undefined,
): T[] {
  if (folderId == null)
    return []
  const chain: T[] = []
  const visited = new Set<number>()
  let folder = folders.find(item => item.id === folderId)
  while (folder) {
    if (visited.has(folder.id))
      throw new Error('HTTP_COLLECTION_INVALID')
    visited.add(folder.id)
    chain.unshift(folder)
    if (folder.parentId === null)
      return chain
    folder = folders.find(item => item.id === folder!.parentId)
  }
  throw new Error('HTTP_COLLECTION_INVALID')
}
export function findHttpCollection<T extends CollectionFolder>(
  folders: T[],
  folderId: number | null | undefined,
): T | undefined {
  return httpFolderChain(folders, folderId)[0]
}
export function resolveHttpFolderConfig(
  folders: CollectionFolder[],
  folderId: number | null | undefined,
): HttpCollectionConfig | undefined {
  let result: HttpCollectionConfig | undefined
  for (const folder of httpFolderChain(folders, folderId)) {
    const config = readHttpCollection(folder)
    if (!config)
      continue
    const settings = applyHttpCollection(config, result)
    result = {
      ...settings,
      postResponseOrder: config.postResponseOrder ?? result?.postResponseOrder,
      variables: [
        ...new Map(
          [...(result?.variables ?? []), ...config.variables]
            .filter(entry => entry.enabled !== false && entry.key)
            .map(entry => [entry.key, entry]),
        ).values(),
      ],
      runtime: mergeHttpCollectionRuntime(config.runtime, result?.runtime),
    }
  }
  return result
}
export function readHttpCollection(
  folder?: CollectionFolder,
): HttpCollectionConfig | undefined {
  if (!folder)
    return undefined
  if (folder.collectionConfigState === 'invalid')
    throw new Error('HTTP_COLLECTION_INVALID')
  if (folder.collectionConfig === undefined)
    return undefined
  const parsed = httpCollectionSchema.safeParse(folder.collectionConfig)
  if (!parsed.success)
    throw new Error('HTTP_COLLECTION_INVALID')
  return parsed.data
}
export function collectionVariables(
  config?: HttpCollectionConfig,
): Record<string, string> {
  return Object.fromEntries(
    (config?.variables ?? [])
      .filter(entry => entry.enabled !== false && entry.key)
      .map(entry => [entry.key, entry.value]),
  )
}

interface RequestSettings {
  headers: {
    key: string
    value: string
    enabled?: boolean
    description?: string
  }[]
  auth: {
    type:
      | 'none'
      | 'inherit'
      | 'basic'
      | 'bearer'
      | 'apikey'
      | 'oauth2'
      | 'awssigv4'
    token?: string
    username?: string
    password?: string
    oauth2?: HttpOAuth2Config
    awsSigV4?: HttpAwsSigV4Config
  }
}
export function applyHttpCollection<T extends RequestSettings>(
  request: T,
  config?: HttpCollectionConfig,
): T {
  const headers = new Map<string, T['headers'][number]>()
  for (const entries of [config?.headers ?? [], request.headers]) {
    const seen = new Set<string>()
    for (const entry of entries) {
      if (entry.enabled === false || !entry.key)
        continue
      const key = entry.key.toLowerCase()
      const previous = headers.get(key)
      // A closer scope overrides the whole header; duplicates within that
      // scope retain their order in the effective request and every preview.
      headers.set(
        key,
        seen.has(key) && previous
          ? {
              ...previous,
              value: `${previous.value}${key === 'cookie' ? '; ' : ', '}${entry.value}`,
            }
          : { ...entry },
      )
      seen.add(key)
    }
  }
  return {
    ...request,
    headers: [...headers.values()],
    auth:
      request.auth.type === 'inherit'
        ? (() => {
            const inherited
              = config?.auth && config.auth.type !== 'inherit'
                ? config.auth
                : { type: 'none' as const }
            return {
              ...inherited,
              ...('oauth2' in inherited && inherited.oauth2
                ? { oauth2: { ...inherited.oauth2 } }
                : {}),
              ...('awsSigV4' in inherited && inherited.awsSigV4
                ? { awsSigV4: { ...inherited.awsSigV4 } }
                : {}),
            }
          })()
        : {
            ...request.auth,
            ...(request.auth.oauth2
              ? { oauth2: { ...request.auth.oauth2 } }
              : {}),
            ...(request.auth.awsSigV4
              ? { awsSigV4: { ...request.auth.awsSigV4 } }
              : {}),
          },
  }
}
export function mergeHttpCollectionRuntime(
  request: HttpRuntime,
  collection?: HttpRuntime,
): HttpRuntime {
  if (!collection)
    return request
  const names = new Set(request.extractions.map(rule => rule.name))
  const extractions = [
    ...collection.extractions.filter(rule => !names.has(rule.name)),
    ...request.extractions,
  ]
  const assertions = [...collection.assertions, ...request.assertions]
  if (assertions.length > 100 || extractions.length > 100)
    throw new Error('HTTP_COLLECTION_RULE_LIMIT')
  return { ...request, extractions, assertions }
}
