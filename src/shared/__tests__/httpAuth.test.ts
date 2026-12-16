import { describe, expect, it } from 'vitest'
import { reactive } from 'vue'
import { workspaceFieldsSchema } from '../aiWorkspace'
import {
  applyHttpApiKey,
  cloneHttpAuth,
  createDefaultHttpAwsSigV4Config,
  createDefaultHttpOAuth2Config,
  DEFAULT_OAUTH2_TOKEN_VARIABLE,
  httpAwsSigV4ConfigSchema,
  httpOAuth2ConfigSchema,
  isValidOAuth2TokenVariable,
  normalizeHttpAwsSigV4Config,
  normalizeHttpOAuth2Config,
  normalizeOAuth2TokenVariable,
} from '../httpAuth'
import { httpCollectionSchema } from '../httpCollection'

describe('aPI key authentication', () => {
  it('preserves URL parameters, replaces the key and leaves the draft unchanged', () => {
    const request = {
      url: 'https://example.test?keep=a%26b&token=old',
      auth: {
        type: 'apikey' as const,
        in: 'query' as const,
        key: 'token',
        value: '{{secret}}',
      },
      headers: [],
      query: [],
    }
    const result = applyHttpApiKey(request, { secret: 'a&b' })
    expect(result.query).toEqual([
      { key: 'keep', value: 'a&b' },
      { key: 'token', value: 'a&b' },
    ])
    expect(request.query).toEqual([])
    expect(applyHttpApiKey(result)).toEqual(result)
  })
  it('replaces headers without regard to case', () => {
    const result = applyHttpApiKey({
      auth: { type: 'apikey', key: 'X-Key', value: 'new' },
      query: [],
      headers: [
        { key: 'x-key', value: 'old' },
        { key: 'Authorization', value: 'custom' },
      ],
    })
    expect(result.headers).toEqual([
      { key: 'Authorization', value: 'custom' },
      { key: 'X-Key', value: 'new' },
    ])
  })

  it('replaces every exact query-key duplicate while preserving a case variant', () => {
    const result = applyHttpApiKey({
      auth: { type: 'apikey', in: 'query', key: 'token', value: 'fresh' },
      headers: [],
      query: [
        { key: 'token', value: 'old-one' },
        { key: 'Token', value: 'case-variant' },
        { key: 'token', value: 'old-two' },
      ],
    })
    expect(result.query).toEqual([
      { key: 'Token', value: 'case-variant' },
      { key: 'token', value: 'fresh' },
    ])
  })
})

it.each(['oauth', 'digest', 'ntlm', 'aws', 'client-cert'])(
  'rejects unsupported %s auth in workspace and collection contracts',
  (type) => {
    expect(workspaceFieldsSchema.shape.auth.safeParse({ type }).success).toBe(
      false,
    )
    expect(httpCollectionSchema.shape.auth.safeParse({ type }).success).toBe(
      false,
    )
  },
)

describe('oAuth 2.0 auth contracts', () => {
  it('accepts valid client_credentials and PKCE configs across schemas', () => {
    const oauth2 = {
      ...createDefaultHttpOAuth2Config(),
      grantType: 'authorization_code_pkce' as const,
      authUrl: 'https://auth.example.com/authorize',
      tokenUrl: 'https://auth.example.com/token',
      clientId: 'client-123',
      scope: 'read write',
      redirectUri: 'masscode://oauth/callback',
      clientAuth: 'header' as const,
    }
    expect(httpOAuth2ConfigSchema.safeParse(oauth2).success).toBe(true)
    expect(
      workspaceFieldsSchema.shape.auth.safeParse({ type: 'oauth2', oauth2 })
        .success,
    ).toBe(true)
    expect(
      httpCollectionSchema.shape.auth.safeParse({ type: 'oauth2', oauth2 })
        .success,
    ).toBe(true)
  })

  it('normalizes token variable names safely and falls back to default', () => {
    expect(normalizeOAuth2TokenVariable('custom_token.v1')).toBe(
      'custom_token.v1',
    )
    expect(normalizeOAuth2TokenVariable('  __proto__  ')).toBe(
      DEFAULT_OAUTH2_TOKEN_VARIABLE,
    )
    expect(normalizeOAuth2TokenVariable('bad var!')).toBe(
      DEFAULT_OAUTH2_TOKEN_VARIABLE,
    )
    expect(normalizeOAuth2TokenVariable(undefined)).toBe(
      DEFAULT_OAUTH2_TOKEN_VARIABLE,
    )
    expect(isValidOAuth2TokenVariable('')).toBe(true)
    expect(isValidOAuth2TokenVariable('api_token')).toBe(true)
    expect(isValidOAuth2TokenVariable('{{env}}_token')).toBe(true)
    expect(isValidOAuth2TokenVariable('bad var!')).toBe(false)
    expect(isValidOAuth2TokenVariable('__proto__')).toBe(false)
  })

  it('normalizes arbitrary oauth2 objects without keeping unknown token fields', () => {
    const normalized = normalizeHttpOAuth2Config({
      grantType: 'authorization_code_pkce',
      tokenUrl: 'https://auth.example.com/token',
      accessToken: 'should-not-persist',
      refreshToken: 'should-not-persist',
    })
    expect(normalized).toEqual({
      grantType: 'authorization_code_pkce',
      tokenUrl: 'https://auth.example.com/token',
    })
  })

  it('clones reactive oauth2 auth into a structuredClone-safe plain object', () => {
    const proxyAuth = reactive({
      type: 'oauth2' as const,
      oauth2: {
        grantType: 'client_credentials' as const,
        tokenUrl: 'https://auth.example.com/token',
        clientId: 'client-1',
      },
    })
    expect(() => structuredClone(proxyAuth)).toThrow()
    const cloned = cloneHttpAuth(proxyAuth)
    expect(() => structuredClone(cloned)).not.toThrow()
    expect(cloned).toEqual({
      type: 'oauth2',
      oauth2: {
        grantType: 'client_credentials',
        tokenUrl: 'https://auth.example.com/token',
        clientId: 'client-1',
      },
    })
  })

  it('validates, normalizes, and clones awsSigV4 auth config safely', () => {
    const defaults = createDefaultHttpAwsSigV4Config()
    expect(httpAwsSigV4ConfigSchema.safeParse(defaults).success).toBe(true)
    expect(
      httpAwsSigV4ConfigSchema.safeParse({ ...defaults, extra: true }).success,
    ).toBe(false)

    expect(
      normalizeHttpAwsSigV4Config({
        accessKeyId: 'AKIA',
        secretAccessKey: 'secret',
        region: 'us-east-1',
        service: 's3',
        unknownField: 'drop',
      }),
    ).toEqual({
      accessKeyId: 'AKIA',
      secretAccessKey: 'secret',
      region: 'us-east-1',
      service: 's3',
    })

    const proxyAuth = reactive({
      type: 'awssigv4' as const,
      awsSigV4: {
        accessKeyId: 'AKIA',
        secretAccessKey: 'secret',
        region: 'us-east-1',
        service: 'execute-api',
        sessionToken: 'sts',
      },
    })
    expect(() => structuredClone(proxyAuth)).toThrow()
    const cloned = cloneHttpAuth(proxyAuth)
    expect(() => structuredClone(cloned)).not.toThrow()
    expect(cloned).toEqual({
      type: 'awssigv4',
      awsSigV4: {
        accessKeyId: 'AKIA',
        secretAccessKey: 'secret',
        region: 'us-east-1',
        service: 'execute-api',
        sessionToken: 'sts',
      },
    })
    expect(
      workspaceFieldsSchema.safeParse({
        auth: {
          type: 'awssigv4',
          awsSigV4: defaults,
        },
      }).success,
    ).toBe(true)
    expect(
      httpCollectionSchema.safeParse({
        documentation: '',
        version: '',
        headers: [],
        variables: [],
        auth: {
          type: 'awssigv4',
          awsSigV4: defaults,
        },
        runtime: { version: 2, extractions: [], assertions: [] },
      }).success,
    ).toBe(true)
  })
})
