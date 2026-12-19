import { describe, expect, it, vi } from 'vitest'

vi.mock('../../../storage', () => ({
  useHttpStorage: () => ({}),
}))

describe('mCP HTTP security helpers', () => {
  it('redacts literal auth secrets while preserving {{variable}} placeholders', async () => {
    const { redactHttpAuth } = await import('../httpItems')
    const redacted = redactHttpAuth({
      type: 'oauth2',
      token: 'ghp_literalTokenValue',
      password: '{{ENV_PASSWORD}}',
      value: 'raw-api-key',
      oauth2: {
        grantType: 'client_credentials',
        tokenUrl: 'https://auth.example/token',
        clientSecret: 'raw-client-secret',
      },
      awsSigV4: {
        accessKeyId: 'AKIA123',
        secretAccessKey: 'raw-aws-secret',
        region: 'us-east-1',
        service: 'execute-api',
        sessionToken: '{{AWS_SESSION}}',
      },
    } as any)

    expect(redacted.token).toBe('••••••••')
    expect(redacted.password).toBe('{{ENV_PASSWORD}}')
    expect(redacted.value).toBe('••••••••')
    expect(redacted.oauth2?.clientSecret).toBe('••••••••')
    expect(redacted.awsSigV4?.secretAccessKey).toBe('••••••••')
    expect(redacted.awsSigV4?.sessionToken).toBe('{{AWS_SESSION}}')
  })
})
