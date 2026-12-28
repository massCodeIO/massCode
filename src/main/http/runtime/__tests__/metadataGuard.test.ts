import type { RequestListener } from 'node:http'
import { createServer } from 'node:http'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { captureDispatcherFactory } from '../../devtools/network'
import {
  BLOCKED_METADATA_HOST_ERROR,
  createHttpDispatcher,
  isBlockedMetadataAddress,
  isBlockedMetadataUrl,
  requestWithRedirects,
} from '../transportCore'

const mockDnsLookup = vi.hoisted(() => vi.fn())

vi.mock('node:dns', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:dns')>()
  return {
    ...actual,
    lookup: mockDnsLookup,
  }
})

const servers: ReturnType<typeof createServer>[] = []

async function startServer(handler: RequestListener) {
  const instance = createServer(handler)
  servers.push(instance)
  await new Promise<void>((resolve, reject) => {
    instance.once('error', reject)
    instance.listen(0, '127.0.0.1', resolve)
  })
  return `http://127.0.0.1:${(instance.address() as { port: number }).port}`
}

afterEach(async () => {
  mockDnsLookup.mockReset()
  for (const instance of servers.splice(0)) {
    instance.closeAllConnections()
    await new Promise<void>(resolve => instance.close(() => resolve()))
  }
})

describe('metadata host and IP guard', () => {
  it.each([
    '169.254.169.254',
    '169.254.170.2',
    '169.254.0.1',
    '169.254.255.254',
    '100.100.100.200',
    '169.254.169.254.',
    'metadata.google.internal',
    'metadata.google.internal.',
    'METADATA.GOOG..',
    'fd00:ec2::254',
    '[fd00:ec2::254]',
    'fd00:0ec2:0:0:0:0:0:0254',
    'fe80::1',
    'fe80::1%en0',
    'febf::1',
    '::ffff:169.254.169.254',
    '::ffff:a9fe:a9fe',
    '::ffff:100.100.100.200',
    '::169.254.169.254',
    '::a9fe:a9fe',
    '64:ff9b::169.254.169.254',
    '64:ff9b::a9fe:a9fe',
    '64:ff9b:1::a9fe:a9fe',
    '64:ff9b::100.100.100.200',
    '::ffff:0:169.254.169.254',
    '::ffff:0:a9fe:a9fe',
    '2002:a9fe:a9fe::1',
  ])('blocks metadata address: %s', (address) => {
    expect(isBlockedMetadataAddress(address)).toBe(true)
  })

  it.each([
    '127.0.0.1',
    'localhost',
    'example.com',
    '10.0.0.1',
    '169.253.169.254',
    '::1',
    '2001:db8::1',
    'fd00:ec2::253',
    '::ffff:127.0.0.1',
    '64:ff9b::8.8.8.8',
    'fec0::1',
    '169.254.169.254::1',
    '2002:0808:0808::1',
  ])('allows non-metadata address: %s', (address) => {
    expect(isBlockedMetadataAddress(address)).toBe(false)
  })

  it.each([
    'http://169.254.169.254/latest/meta-data/',
    'http://169.254.169.254./latest/meta-data/',
    'http://2852039166/latest/meta-data/',
    'http://0251.0376.0251.0376/',
    'http://0xa9fea9fe/',
    'http://[::ffff:169.254.169.254]/latest/meta-data/',
    'http://[64:ff9b::169.254.169.254]/latest/meta-data/',
    'http://[64:ff9b:1::a9fe:a9fe]/latest/meta-data/',
    'http://[fd00:ec2::254]/latest/meta-data/',
    'http://[fe80::1]/',
    'http://metadata.google.internal./computeMetadata/v1/',
    'http://metadata.goog./computeMetadata/v1/',
    '{{host}}/latest/meta-data/',
    'not-a-url',
  ])('blocks metadata or unparseable URL (fail-closed): %s', (url) => {
    expect(isBlockedMetadataUrl(url)).toBe(true)
  })

  it('allows normal http/https URLs', () => {
    expect(isBlockedMetadataUrl('https://example.com/api')).toBe(false)
    expect(isBlockedMetadataUrl('http://127.0.0.1:8080/health')).toBe(false)
  })
})

describe('transport metadata guard enforcement', () => {
  it('blocks initial metadata URLs when blockMetadataHosts is enabled', async () => {
    const dispatcher = createHttpDispatcher({
      protocolVersion: 'http1',
      blockMetadataHosts: true,
    })
    try {
      await expect(
        requestWithRedirects(
          'http://[::ffff:169.254.169.254]/latest/meta-data/',
          { method: 'GET', maxRedirections: 5, dispatcher },
          { protocolVersion: 'http1', blockMetadataHosts: true },
        ),
      ).rejects.toThrow(BLOCKED_METADATA_HOST_ERROR)
    }
    finally {
      await dispatcher.close()
    }
  })

  it.each([
    'http://169.254.169.254/latest/meta-data/',
    'http://[::ffff:169.254.169.254]/latest/meta-data/',
    'http://[64:ff9b::169.254.169.254]/latest/meta-data/',
    'http://metadata.google.internal./computeMetadata/v1/',
  ])('blocks 302 redirect to metadata target %s', async (target) => {
    const origin = await startServer((_req, res) => {
      res.writeHead(302, { Location: target })
      res.end()
    })
    const dispatcher = createHttpDispatcher({
      protocolVersion: 'http1',
      blockMetadataHosts: true,
    })
    try {
      await expect(
        requestWithRedirects(
          origin,
          { method: 'GET', maxRedirections: 5, dispatcher },
          {
            protocolVersion: 'http1',
            followRedirects: true,
            maxRedirects: 5,
            blockMetadataHosts: true,
          },
        ),
      ).rejects.toThrow(BLOCKED_METADATA_HOST_ERROR)
    }
    finally {
      await dispatcher.close()
    }
  })

  it('does not block redirects when blockMetadataHosts is disabled', async () => {
    const finalOrigin = await startServer((_req, res) => {
      res.writeHead(200)
      res.end('ok')
    })
    const startOrigin = await startServer((_req, res) => {
      res.writeHead(302, { Location: `${finalOrigin}/done` })
      res.end()
    })
    const dispatcher = createHttpDispatcher({ protocolVersion: 'http1' })
    try {
      const response = await requestWithRedirects(
        startOrigin,
        { method: 'GET', maxRedirections: 5, dispatcher },
        { protocolVersion: 'http1', followRedirects: true, maxRedirects: 5 },
      )
      expect(response.statusCode).toBe(200)
      expect(await response.body.text()).toBe('ok')
    }
    finally {
      await dispatcher.close()
    }
  })

  it.each([
    '169.254.169.254',
    'fd00:ec2::254',
    '::ffff:169.254.169.254',
    '64:ff9b::169.254.169.254',
  ])('blocks DNS resolution returning metadata IP %s', async (resolvedIp) => {
    mockDnsLookup.mockImplementation(
      (
        _hostname: string,
        options: { all?: boolean } | undefined,
        callback: (
          error: Error | null,
          address: string | Array<{ address: string, family: number }>,
          family?: number,
        ) => void,
      ) => {
        if (options?.all) {
          callback(null, [{ address: resolvedIp, family: resolvedIp.includes(':') ? 6 : 4 }])
        }
        else {
          callback(null, resolvedIp, resolvedIp.includes(':') ? 6 : 4)
        }
      },
    )

    const dispatcher = createHttpDispatcher({
      protocolVersion: 'http1',
      blockMetadataHosts: true,
    })
    try {
      await expect(
        requestWithRedirects(
          'http://rebind.example.test/latest/meta-data/',
          { method: 'GET', maxRedirections: 0, dispatcher },
          { protocolVersion: 'http1', blockMetadataHosts: true },
        ),
      ).rejects.toThrow(BLOCKED_METADATA_HOST_ERROR)
      expect(mockDnsLookup).toHaveBeenCalled()
    }
    finally {
      await dispatcher.close()
    }
  })

  it('preserves guarded DNS lookup when composed with captureDispatcherFactory', async () => {
    mockDnsLookup.mockImplementation(
      (
        _hostname: string,
        options: { all?: boolean } | undefined,
        callback: (
          error: Error | null,
          address: string | Array<{ address: string, family: number }>,
          family?: number,
        ) => void,
      ) => {
        if (options?.all) {
          callback(null, [{ address: '169.254.169.254', family: 4 }])
        }
        else {
          callback(null, '169.254.169.254', 4)
        }
      },
    )

    const dispatcher = createHttpDispatcher(
      {
        protocolVersion: 'http1',
        blockMetadataHosts: true,
      },
      captureDispatcherFactory,
    )
    try {
      await expect(
        requestWithRedirects(
          'http://capture-rebind.example.test/latest/meta-data/',
          { method: 'GET', maxRedirections: 0, dispatcher },
          { protocolVersion: 'http1', blockMetadataHosts: true },
        ),
      ).rejects.toThrow(BLOCKED_METADATA_HOST_ERROR)
      expect(mockDnsLookup).toHaveBeenCalled()
    }
    finally {
      await dispatcher.close()
    }
  })
})
