import type { RequestListener } from 'node:http'
import { Buffer } from 'node:buffer'
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyHttpCollection } from '../../../../shared/httpCollection'
import { HttpCookieJar } from '../../cookies/jar'
import {
  buildCanonicalQueryString,
  buildCanonicalUri,
  collectAwsSigV4Secrets,
  encodeRfc3986,
  signAwsSigV4,
} from '../awsSigV4'
import { executeHttpRequest } from '../execute'
import { resetHttpSession } from '../session'

const state = vi.hoisted(() => ({
  jar: null as unknown as HttpCookieJar,
  historyAppend: vi.fn((entry: Record<string, unknown>) => ({
    id: 1,
    ...entry,
  })),
  activeEnvironmentId: 1 as number | null,
  environments: [
    {
      id: 1,
      name: 'Dev',
      variables: {
        awsAccessKey: 'AKIAIOSFODNN7EXAMPLE',
        awsRegion: 'us-east-1',
        awsService: 'execute-api',
      },
      secretKeys: ['awsSecretKey', 'awsSessionToken'],
    },
  ],
  secrets: {
    1: {
      awsSecretKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
      awsSessionToken: 'sts-session-secret-token-value',
    },
  } as Record<string, Record<string, string>>,
  folders: [] as Array<{
    id: number
    parentId: number | null
    createdAt: number
    collectionConfig?: unknown
  }>,
  savedRequest: null as null | {
    id: number
    folderId: number | null
    createdAt: number
    runtimeState: 'ready'
    pendingCloudDownload: boolean
  },
}))

vi.mock('electron', () => ({
  shell: {
    openExternal: vi.fn(async () => {}),
  },
}))
vi.mock('../../scripts/trust', () => ({
  scriptsTrusted: () => true,
}))
vi.mock('../../scripts/execute', () => ({
  executeScript: async () => ({
    output: { variables: {}, tests: [] },
  }),
}))
vi.mock('../../cookies/store', () => ({ getHttpCookieJar: () => state.jar }))
vi.mock('../../secrets', () => ({
  getEnvironmentSecrets: (id: string) => state.secrets[id] ?? {},
}))
vi.mock('../../../storage/providers/markdown/runtime/paths', () => ({
  getVaultPath: () => '/aws-sigv4-runtime-test',
}))
vi.mock('../../../storage', () => ({
  useHttpStorage: () => ({
    environments: {
      getActiveEnvironmentId: () => state.activeEnvironmentId,
      getEnvironments: () => state.environments,
    },
    requests: {
      getRequestById: (id: number) =>
        state.savedRequest?.id === id ? state.savedRequest : null,
    },
    folders: {
      getFolders: () => state.folders,
    },
    history: {
      appendEntry: state.historyAppend,
    },
  }),
}))

const servers: ReturnType<typeof createServer>[] = []

async function startServer(handler: RequestListener) {
  const instance = createServer(handler)
  servers.push(instance)
  await new Promise<void>((resolve, reject) => {
    instance.once('error', reject)
    instance.listen(0, '127.0.0.1', resolve)
  })
  return (instance.address() as { port: number }).port
}

async function readBody(req: Parameters<RequestListener>[0]): Promise<string> {
  const chunks: Buffer[] = []
  for await (const chunk of req)
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
  return Buffer.concat(chunks).toString('utf-8')
}

beforeEach(() => {
  state.jar = new HttpCookieJar()
  state.historyAppend.mockClear()
  state.activeEnvironmentId = 1
  state.folders = []
  state.savedRequest = null
  resetHttpSession()
})

afterEach(async () => {
  while (servers.length) {
    const instance = servers.pop()
    if (instance) {
      instance.closeAllConnections?.()
      await new Promise<void>(resolve => instance.close(() => resolve()))
    }
  }
})

describe('awsSigV4 runtime', () => {
  const officialConfig = {
    accessKeyId: 'AKIDEXAMPLE',
    secretAccessKey: 'wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY',
    region: 'us-east-1',
    service: 'service',
  }

  it('matches official AWS SigV4 get-vanilla test vector', () => {
    const signed = signAwsSigV4({
      method: 'GET',
      url: 'https://example.amazonaws.com/',
      headers: {},
      config: officialConfig,
      now: new Date('2015-08-30T12:36:00.000Z'),
      includeContentSha256: false,
    })

    expect(signed['X-Amz-Date']).toBe('20150830T123600Z')
    expect(signed['X-Amz-Content-Sha256']).toBeUndefined()
    expect(signed.Authorization).toBe(
      'AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE/20150830/us-east-1/service/aws4_request, SignedHeaders=host;x-amz-date, Signature=5fa00fa31553b73ebf1942676e86291e8372ff2a2260956d9b8aae1d763fbf31',
    )
  })

  it('matches official AWS SigV4 get-vanilla-query-order-key-case test vector', () => {
    const signed = signAwsSigV4({
      method: 'GET',
      url: 'https://example.amazonaws.com/?Param2=value2&Param1=value1',
      headers: {},
      config: officialConfig,
      now: new Date('2015-08-30T12:36:00.000Z'),
      includeContentSha256: false,
    })

    expect(signed.Authorization).toBe(
      'AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE/20150830/us-east-1/service/aws4_request, SignedHeaders=host;x-amz-date, Signature=b97d918cfa904a5beff61c982a1b6f458b799221646efd99d3219ec94cdf2500',
    )
  })

  it('signs POST body with X-Amz-Content-Sha256 and supports S3 vs non-S3 URI canonicalization', () => {
    expect(encodeRfc3986('a!\'()*b')).toBe('a%21%27%28%29%2Ab')
    expect(buildCanonicalUri('/bucket//path%20name/file', 's3')).toBe(
      '/bucket//path%20name/file',
    )
    expect(buildCanonicalUri('/bucket//path%20name/file', 's3-outposts')).toBe(
      '/bucket//path%20name/file',
    )
    expect(
      buildCanonicalUri('/bucket//path%20name/file', 's3-object-lambda'),
    ).toBe('/bucket//path%20name/file')
    expect(buildCanonicalUri('/bucket//path%20name/file', 's3express')).toBe(
      '/bucket//path%20name/file',
    )
    expect(buildCanonicalUri('/v1//users/john%20doe', 'execute-api')).toBe(
      '/v1/users/john%2520doe',
    )
    expect(
      buildCanonicalUri('/model/anthropic.claude-3:0/invoke', 'bedrock-runtime'),
    ).toBe('/model/anthropic.claude-3%3A0/invoke')
    expect(
      buildCanonicalUri(
        '/model/anthropic.claude-3%3A0/invoke',
        'bedrock-runtime',
      ),
    ).toBe('/model/anthropic.claude-3%253A0/invoke')
    expect(
      buildCanonicalQueryString(
        new URL('https://example.com/?b=2&a=z&a=a&empty='),
      ),
    ).toBe('a=a&a=z&b=2&empty=')

    const body = '{"hello":"world"}'
    const signed = signAwsSigV4({
      method: 'POST',
      url: 'https://api.example.com/v1/items',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'stale-auth',
        'X-Amz-Date': 'stale-date',
      },
      body,
      config: {
        ...officialConfig,
        service: 'execute-api',
        sessionToken: 'temp-sts-token',
      },
      now: new Date('2026-12-16T10:00:00.000Z'),
    })

    const expectedHash = createHash('sha256').update(body).digest('hex')
    expect(signed['X-Amz-Date']).toBe('20261216T100000Z')
    expect(signed['X-Amz-Content-Sha256']).toBe(expectedHash)
    expect(signed['X-Amz-Security-Token']).toBe('temp-sts-token')
    expect(signed.Authorization).toContain(
      'Credential=AKIDEXAMPLE/20261216/us-east-1/execute-api/aws4_request',
    )
    expect(signed.Authorization).toContain(
      'SignedHeaders=content-type;host;x-amz-content-sha256;x-amz-date;x-amz-security-token',
    )
  })

  it('respects explicit X-Amz-Content-Sha256 such as UNSIGNED-PAYLOAD', () => {
    const signed = signAwsSigV4({
      method: 'PUT',
      url: 'https://s3.us-east-1.amazonaws.com/bucket/key.bin',
      headers: {
        'X-Amz-Content-Sha256': 'UNSIGNED-PAYLOAD',
      },
      body: 'large-payload',
      config: {
        ...officialConfig,
        service: 's3',
      },
      now: new Date('2026-12-16T10:00:00.000Z'),
    })

    expect(signed['X-Amz-Content-Sha256']).toBe('UNSIGNED-PAYLOAD')
    expect(signed.Authorization).toContain(
      'SignedHeaders=host;x-amz-content-sha256;x-amz-date',
    )
  })

  it('throws HTTP_AWS_SIGV4_CONFIG_REQUIRED when required fields are missing and collects secrets', () => {
    expect(() =>
      signAwsSigV4({
        method: 'GET',
        url: 'https://example.com/',
        headers: {},
        config: {
          accessKeyId: '',
          secretAccessKey: 'secret',
          region: 'us-east-1',
          service: 's3',
        },
      }),
    ).toThrow('HTTP_AWS_SIGV4_CONFIG_REQUIRED')

    expect(
      collectAwsSigV4Secrets({
        accessKeyId: 'AKIA',
        secretAccessKey: 'sec',
        region: 'us-east-1',
        service: 's3',
        sessionToken: 'tok',
      }),
    ).toEqual(['sec', 'tok'])
  })

  it('signs live HTTP POST request, inherits collection config, and masks secrets in history and errors', async () => {
    let receivedHeaders: Record<string, string | string[] | undefined> = {}
    let receivedBody = ''
    const port = await startServer(async (req, res) => {
      receivedHeaders = req.headers
      receivedBody = await readBody(req)
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ ok: true }))
    })

    const collectionConfig = emptyHttpCollection()
    collectionConfig.auth = {
      type: 'awssigv4',
      awsSigV4: {
        accessKeyId: '{{awsAccessKey}}',
        secretAccessKey: '{{awsSecretKey}}',
        region: '{{awsRegion}}',
        service: '{{awsService}}',
        sessionToken: '{{awsSessionToken}}',
      },
    }
    state.folders = [
      {
        id: 10,
        parentId: null,
        createdAt: 1,
        collectionConfig,
      },
    ]
    state.savedRequest = {
      id: 42,
      folderId: 10,
      createdAt: 1,
      runtimeState: 'ready',
      pendingCloudDownload: false,
    }

    const bodyPayload = JSON.stringify({ action: 'ListBuckets' })
    const result = await executeHttpRequest({
      requestId: 42,
      environmentId: 1,
      request: {
        method: 'POST',
        url: `http://127.0.0.1:${port}/prod/action`,
        headers: [],
        query: [{ key: 'Action', value: 'ListBuckets' }],
        bodyType: 'json',
        body: bodyPayload,
        formData: [],
        auth: { type: 'inherit' },
      },
    })

    expect(result.status).toBe(200)
    expect(receivedBody).toBe(bodyPayload)
    expect(String(receivedHeaders.authorization)).toMatch(
      /^AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE\/\d{8}\/us-east-1\/execute-api\/aws4_request, SignedHeaders=/,
    )
    expect(receivedHeaders['x-amz-date']).toMatch(/^\d{8}T\d{6}Z$/)
    expect(receivedHeaders['x-amz-content-sha256']).toBe(
      createHash('sha256').update(bodyPayload).digest('hex'),
    )
    expect(receivedHeaders['x-amz-security-token']).toBe(
      'sts-session-secret-token-value',
    )

    const historyCall = state.historyAppend.mock.calls.at(-1)?.[0]
    const historySerialized = JSON.stringify(historyCall)
    expect(historySerialized).not.toContain(
      'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
    )
    expect(historySerialized).not.toContain('sts-session-secret-token-value')

    const missingConfigResult = await executeHttpRequest({
      requestId: null,
      environmentId: 1,
      request: {
        method: 'GET',
        url: `http://127.0.0.1:${port}/missing`,
        headers: [],
        query: [],
        bodyType: 'none',
        body: null,
        formData: [],
        auth: {
          type: 'awssigv4',
          awsSigV4: {
            accessKeyId: 'AKIA',
            secretAccessKey: 'literal-secret-key',
            region: '',
            service: 's3',
            sessionToken: 'literal-sts-token',
          },
        },
      },
    })

    expect(missingConfigResult.error).toBe('HTTP_AWS_SIGV4_CONFIG_REQUIRED')
    const errorSerialized = JSON.stringify(
      state.historyAppend.mock.calls.at(-1)?.[0],
    )
    expect(errorSerialized).not.toContain('literal-secret-key')
    expect(errorSerialized).not.toContain('literal-sts-token')
  })

  it('matches AWS SigV4 get-space and get-utf8 double-encoding vectors for non-S3 services', () => {
    const spaceSigned = signAwsSigV4({
      method: 'GET',
      url: 'https://example.amazonaws.com/%20',
      headers: {},
      config: officialConfig,
      now: new Date('2015-08-30T12:36:00.000Z'),
      includeContentSha256: false,
    })
    expect(spaceSigned.Authorization).toBe(
      'AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE/20150830/us-east-1/service/aws4_request, SignedHeaders=host;x-amz-date, Signature=73b4673bc02d62bd45d8ef977729a69fc4f165df9972e1150c3241a08f5ca127',
    )

    const utf8Signed = signAwsSigV4({
      method: 'GET',
      url: 'https://example.amazonaws.com/\u1234',
      headers: {},
      config: officialConfig,
      now: new Date('2015-08-30T12:36:00.000Z'),
      includeContentSha256: false,
    })
    expect(utf8Signed.Authorization).toBe(
      'AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE/20150830/us-east-1/service/aws4_request, SignedHeaders=host;x-amz-date, Signature=697b34846207a3f72246f99d74ae1ee4fe54f44bb06730c58a0d339eb079596d',
    )
  })

  it('ignores blank X-Amz-Content-Sha256 and excludes hop-by-hop/cookie headers from SignedHeaders', () => {
    const signed = signAwsSigV4({
      method: 'GET',
      url: 'https://example.amazonaws.com/test',
      headers: {
        'x-amz-content-sha256': '   ',
        'Cookie': 'session=abc',
        'Connection': 'keep-alive',
        'User-Agent': 'massCode/6.4',
        'X-Custom': '  one   two  ',
      },
      config: officialConfig,
      now: new Date('2015-08-30T12:36:00.000Z'),
    })

    const emptySha256 = createHash('sha256').update('').digest('hex')
    expect(signed['X-Amz-Content-Sha256']).toBe(emptySha256)
    expect(signed['x-amz-content-sha256']).toBeUndefined()
    expect(signed.Cookie).toBe('session=abc')
    expect(signed.Connection).toBe('keep-alive')
    expect(signed['User-Agent']).toBe('massCode/6.4')
    expect(signed.Authorization).toContain(
      'SignedHeaders=host;x-amz-content-sha256;x-amz-date;x-custom,',
    )
    expect(signed.Authorization).not.toContain(';cookie')
    expect(signed.Authorization).not.toContain(';connection')
    expect(signed.Authorization).not.toContain(';user-agent')
  })

  it('masks AWS SigV4 secrets in historyError when execution fails before or during request', async () => {
    const literalSecret = 'early-aws-secret-before-signing'
    const literalToken = 'early-aws-sts-before-signing'

    const binaryFail = await executeHttpRequest({
      requestId: null,
      environmentId: 1,
      request: {
        method: 'POST',
        url: 'http://127.0.0.1/early-fail',
        headers: [],
        query: [],
        bodyType: 'binary',
        body: '/nonexistent/path/to/binary.bin',
        formData: [],
        auth: {
          type: 'awssigv4',
          awsSigV4: {
            accessKeyId: 'AKIA-EARLY',
            secretAccessKey: literalSecret,
            region: 'us-east-1',
            service: 's3',
            sessionToken: literalToken,
          },
        },
      },
    })

    expect(binaryFail.error).toBe('HTTP_BODY_FILE_UNAVAILABLE')
    const binarySerialized = JSON.stringify(
      state.historyAppend.mock.calls.at(-1)?.[0],
    )
    expect(binarySerialized).not.toContain(literalSecret)
    expect(binarySerialized).not.toContain(literalToken)
  })
})
