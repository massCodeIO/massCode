import type {
  HttpAuth,
  HttpAwsSigV4Config,
  HttpHeaderEntry,
  HttpOAuth2Config,
  HttpQueryEntry,
} from '../main/types/http'
import { z } from 'zod'
import { interpolateHttpVariables } from './httpVariables'

export const DEFAULT_OAUTH2_TOKEN_VARIABLE = 'oauth2_access_token'
export const DEFAULT_OAUTH2_HEADER_PREFIX = 'Bearer'
export const DEFAULT_OAUTH2_DEEPLINK_REDIRECT_URI = 'masscode://oauth/callback'

const OAUTH2_TOKEN_VARIABLE_RE
  = /^(?!__proto__$|constructor$|prototype$)[\w.-]{1,128}$/u

export const httpOAuth2ConfigSchema = z
  .object({
    grantType: z.enum(['client_credentials', 'authorization_code_pkce']),
    authUrl: z.string().max(8192).optional(),
    tokenUrl: z.string().max(8192),
    clientId: z.string().max(32768).optional(),
    clientSecret: z.string().max(32768).optional(),
    scope: z.string().max(32768).optional(),
    audience: z.string().max(32768).optional(),
    redirectUri: z.string().max(8192).optional(),
    clientAuth: z.enum(['body', 'header']).optional(),
    headerPrefix: z.string().max(128).optional(),
    tokenVariable: z.string().max(128).optional(),
  })
  .strict()

export function createDefaultHttpOAuth2Config(): HttpOAuth2Config {
  return {
    grantType: 'client_credentials',
    authUrl: '',
    tokenUrl: '',
    clientId: '',
    clientSecret: '',
    scope: '',
    audience: '',
    redirectUri: '',
    clientAuth: 'body',
    headerPrefix: DEFAULT_OAUTH2_HEADER_PREFIX,
    tokenVariable: DEFAULT_OAUTH2_TOKEN_VARIABLE,
  }
}

export function isValidOAuth2TokenVariable(raw?: string): boolean {
  const trimmed = raw?.trim()
  if (!trimmed)
    return true
  if (OAUTH2_TOKEN_VARIABLE_RE.test(trimmed))
    return true
  return /\{\{\s*[\w.-]+\s*\}\}/u.test(trimmed)
}

export function normalizeOAuth2TokenVariable(raw?: string): string {
  const trimmed = raw?.trim()
  if (trimmed && OAUTH2_TOKEN_VARIABLE_RE.test(trimmed))
    return trimmed
  return DEFAULT_OAUTH2_TOKEN_VARIABLE
}

export function normalizeHttpOAuth2Config(raw?: unknown): HttpOAuth2Config {
  const data
    = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const grantType
    = data.grantType === 'authorization_code_pkce'
      ? 'authorization_code_pkce'
      : 'client_credentials'
  const config: HttpOAuth2Config = {
    grantType,
    tokenUrl: typeof data.tokenUrl === 'string' ? data.tokenUrl : '',
  }
  if (typeof data.authUrl === 'string')
    config.authUrl = data.authUrl
  if (typeof data.clientId === 'string')
    config.clientId = data.clientId
  if (typeof data.clientSecret === 'string')
    config.clientSecret = data.clientSecret
  if (typeof data.scope === 'string')
    config.scope = data.scope
  if (typeof data.audience === 'string')
    config.audience = data.audience
  if (typeof data.redirectUri === 'string')
    config.redirectUri = data.redirectUri
  if (data.clientAuth === 'body' || data.clientAuth === 'header')
    config.clientAuth = data.clientAuth
  if (typeof data.headerPrefix === 'string')
    config.headerPrefix = data.headerPrefix
  if (typeof data.tokenVariable === 'string')
    config.tokenVariable = data.tokenVariable
  return config
}

export const httpAwsSigV4ConfigSchema = z
  .object({
    accessKeyId: z.string().max(32768),
    secretAccessKey: z.string().max(32768),
    region: z.string().max(256),
    service: z.string().max(256),
    sessionToken: z.string().max(32768).optional(),
  })
  .strict()

export function createDefaultHttpAwsSigV4Config(): HttpAwsSigV4Config {
  return {
    accessKeyId: '',
    secretAccessKey: '',
    region: '',
    service: '',
    sessionToken: '',
  }
}

export function normalizeHttpAwsSigV4Config(
  raw?: unknown,
): HttpAwsSigV4Config {
  const data
    = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const config: HttpAwsSigV4Config = {
    accessKeyId: typeof data.accessKeyId === 'string' ? data.accessKeyId : '',
    secretAccessKey:
      typeof data.secretAccessKey === 'string' ? data.secretAccessKey : '',
    region: typeof data.region === 'string' ? data.region : '',
    service: typeof data.service === 'string' ? data.service : '',
  }
  if (typeof data.sessionToken === 'string')
    config.sessionToken = data.sessionToken
  return config
}

export function cloneHttpAuth<
  T extends Pick<HttpAuth, 'type' | 'oauth2' | 'awsSigV4'>,
>(auth: T): T {
  return {
    ...auth,
    ...(auth.oauth2 ? { oauth2: { ...auth.oauth2 } } : {}),
    ...(auth.awsSigV4 ? { awsSigV4: { ...auth.awsSigV4 } } : {}),
  }
}

export function applyHttpApiKey<
  T extends {
    url?: string
    auth: HttpAuth
    headers: HttpHeaderEntry[]
    query: HttpQueryEntry[]
  },
>(request: T, variables: Record<string, string> = {}): T {
  if (request.auth.type !== 'apikey')
    return request
  const key = interpolateHttpVariables(request.auth.key ?? '', variables)
  const value = interpolateHttpVariables(request.auth.value ?? '', variables)
  const auth = { ...request.auth, type: 'none' as const, key, value }
  if (!key)
    return { ...request, auth }
  if (request.auth.in === 'query') {
    let query = request.query
    if (!query.length && request.url) {
      const search = request.url.split('#')[0].split('?')[1]
      if (search) {
        query = [...new URLSearchParams(search)].map(([key, value]) => ({
          key,
          value,
        }))
      }
    }
    return {
      ...request,
      auth,
      query: [...query.filter(entry => entry.key !== key), { key, value }],
    }
  }
  return {
    ...request,
    auth,
    headers: [
      ...request.headers.filter(
        entry => entry.key.toLowerCase() !== key.toLowerCase(),
      ),
      { key, value },
    ],
  }
}
