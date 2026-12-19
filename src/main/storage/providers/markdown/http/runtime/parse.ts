import type {
  HttpAuth,
  HttpBodyType,
  HttpFormDataEntry,
  HttpHeaderEntry,
  HttpMethod,
  HttpQueryEntry,
  HttpRequestFrontmatter,
} from './types'
import yaml from 'js-yaml'
import {
  normalizeHttpAwsSigV4Config,
  normalizeHttpOAuth2Config,
} from '../../../../../../shared/httpAuth'
import { normalizeFlag } from '../../runtime/normalizers'

const FRONTMATTER_RE = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/
const HTTP_METHODS: HttpMethod[] = [
  'GET',
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
  'HEAD',
  'OPTIONS',
]
const HTTP_BODY_TYPES: HttpBodyType[] = [
  'none',
  'json',
  'graphql',
  'text',
  'form-urlencoded',
  'multipart',
  'binary',
]

export function splitFrontmatter(source: string): {
  body: string
  frontmatter: HttpRequestFrontmatter
  hasFrontmatter: boolean
} {
  const match = source.match(FRONTMATTER_RE)

  if (!match) {
    return { body: source, frontmatter: {}, hasFrontmatter: false }
  }

  const parsed = yaml.load(match[1], { schema: yaml.JSON_SCHEMA })
  return {
    body: match[2] || '',
    frontmatter:
      parsed && typeof parsed === 'object'
        ? (parsed as HttpRequestFrontmatter)
        : {},
    hasFrontmatter: true,
  }
}

export function normalizeMethod(value: unknown): HttpMethod {
  if (typeof value !== 'string') {
    return 'GET'
  }

  const upper = value.toUpperCase() as HttpMethod
  return HTTP_METHODS.includes(upper) ? upper : 'GET'
}

export function normalizeBodyType(value: unknown): HttpBodyType {
  if (typeof value !== 'string') {
    return 'none'
  }

  return HTTP_BODY_TYPES.includes(value as HttpBodyType)
    ? (value as HttpBodyType)
    : 'none'
}

function normalizeKeyValueEntries<T extends { key: string, value: string }>(
  raw: unknown,
  extra?: (entry: Record<string, unknown>) => Partial<T>,
): T[] {
  if (!Array.isArray(raw)) {
    return []
  }

  return raw
    .filter((entry): entry is Record<string, unknown> =>
      Boolean(entry && typeof entry === 'object'),
    )
    .map((entry) => {
      const key = typeof entry.key === 'string' ? entry.key : ''
      const value = typeof entry.value === 'string' ? entry.value : ''
      return { key, value, ...(extra ? extra(entry) : {}) } as T
    })
}

function pickKvExtras(entry: Record<string, unknown>): {
  description?: string
  enabled?: boolean
} {
  const extras: { description?: string, enabled?: boolean } = {}
  if (typeof entry.description === 'string') {
    extras.description = entry.description
  }
  if (typeof entry.enabled === 'boolean') {
    extras.enabled = entry.enabled
  }
  return extras
}

function normalizeHeaders(raw: unknown): HttpHeaderEntry[] {
  return normalizeKeyValueEntries<HttpHeaderEntry>(raw, pickKvExtras)
}

function normalizeQuery(raw: unknown): HttpQueryEntry[] {
  return normalizeKeyValueEntries<HttpQueryEntry>(raw, pickKvExtras)
}

function normalizeFormData(raw: unknown): HttpFormDataEntry[] {
  return normalizeKeyValueEntries<HttpFormDataEntry>(raw, (entry) => {
    const type = entry.type === 'file' ? 'file' : 'text'
    return { type, ...pickKvExtras(entry) }
  })
}

function normalizeAuth(raw: unknown): HttpAuth {
  if (!raw || typeof raw !== 'object') {
    return { type: 'none' }
  }

  const data = raw as Record<string, unknown>
  const type
    = data.type === 'inherit'
      || data.type === 'bearer'
      || data.type === 'basic'
      || data.type === 'apikey'
      || data.type === 'oauth2'
      || data.type === 'awssigv4'
      ? data.type
      : 'none'

  const auth: HttpAuth = { type }
  if (typeof data.key === 'string')
    auth.key = data.key
  if (typeof data.value === 'string')
    auth.value = data.value
  if (data.in === 'header' || data.in === 'query')
    auth.in = data.in
  if (typeof data.token === 'string')
    auth.token = data.token
  if (typeof data.username === 'string')
    auth.username = data.username
  if (typeof data.password === 'string')
    auth.password = data.password
  if (data.oauth2 && typeof data.oauth2 === 'object')
    auth.oauth2 = normalizeHttpOAuth2Config(data.oauth2)
  if (data.awsSigV4 && typeof data.awsSigV4 === 'object')
    auth.awsSigV4 = normalizeHttpAwsSigV4Config(data.awsSigV4)

  return auth
}

export interface ParsedRequestFile {
  body: string
  description: string
  frontmatter: HttpRequestFrontmatter
  hasFrontmatter: boolean
  normalized: {
    protocol?: 'http' | 'websocket'
    method: HttpMethod
    url: string
    headers: HttpHeaderEntry[]
    query: HttpQueryEntry[]
    bodyType: HttpBodyType
    body: string | null
    formData: HttpFormDataEntry[]
    auth: HttpAuth
    isDeleted: number
    isFavorites: number
  }
}

export function parseRequestFile(source: string): ParsedRequestFile {
  const { body, frontmatter, hasFrontmatter } = splitFrontmatter(source)
  const fm = frontmatter

  return {
    body,
    description: body,
    frontmatter: fm,
    hasFrontmatter,
    normalized: {
      protocol: fm.protocol === 'websocket' ? 'websocket' : undefined,
      method: normalizeMethod(fm.method),
      url: typeof fm.url === 'string' ? fm.url : '',
      headers: normalizeHeaders(fm.headers),
      query: normalizeQuery(fm.query),
      bodyType: normalizeBodyType(fm.bodyType),
      body: typeof fm.body === 'string' ? fm.body : null,
      formData: normalizeFormData(fm.formData),
      auth: normalizeAuth(fm.auth),
      isDeleted: normalizeFlag(fm.isDeleted),
      isFavorites: normalizeFlag(fm.isFavorites),
    },
  }
}
