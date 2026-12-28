import type { HttpRuntime, HttpRuntimeResult } from '../../shared/httpRuntime'
import type { HttpScriptResult } from '../../shared/httpScripts'

export type HttpMethod =
  | 'GET'
  | 'POST'
  | 'PUT'
  | 'PATCH'
  | 'DELETE'
  | 'HEAD'
  | 'OPTIONS'

export type HttpBodyType =
  | 'none'
  | 'json'
  | 'graphql'
  | 'text'
  | 'form-urlencoded'
  | 'multipart'
  | 'binary'

export type HttpAuthType =
  | 'inherit'
  | 'none'
  | 'bearer'
  | 'basic'
  | 'apikey'
  | 'oauth2'
  | 'awssigv4'

export interface HttpAwsSigV4Config {
  accessKeyId: string
  secretAccessKey: string
  region: string
  service: string
  sessionToken?: string
}

export type HttpOAuth2GrantType =
  | 'client_credentials'
  | 'authorization_code_pkce'

export type HttpOAuth2ClientAuth = 'body' | 'header'

export interface HttpOAuth2Config {
  grantType: HttpOAuth2GrantType
  authUrl?: string
  tokenUrl: string
  clientId?: string
  clientSecret?: string
  scope?: string
  audience?: string
  redirectUri?: string
  clientAuth?: HttpOAuth2ClientAuth
  headerPrefix?: string
  tokenVariable?: string
}

export interface HttpHeaderEntry {
  key: string
  value: string
  description?: string
  enabled?: boolean
}

export interface HttpQueryEntry {
  key: string
  value: string
  description?: string
  enabled?: boolean
}

export interface HttpFormDataEntry {
  enabled?: boolean
  description?: string
  key: string
  type: 'text' | 'file'
  value: string
}

export interface HttpAuth {
  key?: string
  value?: string
  in?: 'header' | 'query'
  type: HttpAuthType
  token?: string
  username?: string
  password?: string
  oauth2?: HttpOAuth2Config
  awsSigV4?: HttpAwsSigV4Config
}

export interface HttpOAuth2TokenRequestPayload {
  oauth2: HttpOAuth2Config
  environmentId: number | null
  requestId?: number | null
  folderId?: number | null
  refresh?: boolean
  skipCertificateVerification?: boolean
  timeoutMs?: number
}

export interface HttpOAuth2StatusPayload {
  environmentId: number | null
  tokenVariable?: string
  requestId?: number | null
  folderId?: number | null
}

export interface HttpOAuth2TokenStatus {
  hasToken: boolean
  hasRefreshToken: boolean
  tokenVariable: string
  tokenType?: string
  scope?: string
  expiresAt?: number
  fetchedAt?: number
  expired: boolean
}

export interface HttpOAuth2TokenResult {
  ok: boolean
  status?: HttpOAuth2TokenStatus
  error?: string
}

export interface HttpOAuth2ClearResult {
  ok: boolean
  status: HttpOAuth2TokenStatus
}

export interface HttpExecuteRequest {
  method: HttpMethod
  url: string
  headers: HttpHeaderEntry[]
  query: HttpQueryEntry[]
  bodyType: HttpBodyType
  body: string | null
  formData: HttpFormDataEntry[]
  auth: HttpAuth
}

export interface HttpExecutePayload {
  request: HttpExecuteRequest
  runtime?: HttpRuntime
  requestId: number | null
  environmentId: number | null
  streamId?: string
  skipCertificateVerification?: boolean
  timeoutMs?: number
  transport?: import('../../shared/httpTransport').HttpTransport
  blockMetadataHosts?: boolean
}

export interface HttpGraphqlIntrospectPayload {
  request: HttpExecuteRequest
  requestId: number | null
  environmentId: number | null
  skipCertificateVerification?: boolean
  timeoutMs?: number
  transport?: import('../../shared/httpTransport').HttpTransport
  requestTransport?: import('../../shared/httpTransport').HttpTransport
}

export interface HttpGraphqlIntrospectResult {
  ok: boolean
  introspection?: import('graphql').IntrospectionQuery
  status?: number | null
  durationMs: number
  error?: string
}

export interface HttpSecretPayload {
  environmentId: number
  key: string
}

export interface HttpSecretSetPayload extends HttpSecretPayload {
  value: string
}

export type HttpSecretMutationError =
  | 'invalidKey'
  | 'notFound'
  | 'unavailable'
  | 'unknown'

export interface HttpSecretMutationResult {
  ok: boolean
  error?: HttpSecretMutationError
}

export type HttpResponseBodyKind = 'text' | 'json' | 'binary' | 'sse'

export interface HttpExecuteResult {
  historyId?: number | null
  executionTrace?: {
    method: string
    url: string
    requestHeaders?: string
    truncated?: boolean
    status?: number
    location?: string
  }[]
  graphql?: import('../../shared/httpGraphql').GraphqlResponseState
  sse?: import('../../shared/httpSse').HttpSseResult
  scriptResults?: HttpScriptResult[]
  runtimeResults?: {
    extractions: HttpRuntimeResult[]
    assertions: HttpRuntimeResult[]
  }
  sessionNames?: string[]
  discarded?: boolean
  status: number | null
  statusText: string
  headers: HttpHeaderEntry[]
  body: string
  bodyKind: HttpResponseBodyKind
  durationMs: number
  sizeBytes: number
  truncated: boolean
  error?: string
}
