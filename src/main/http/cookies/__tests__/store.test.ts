import { Buffer } from 'node:buffer'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const data = { vault: '/vault', vaults: {} as Record<string, unknown> }
  return {
    data,
    encryptionAvailable: true,
    encryptString: vi.fn((value: string) =>
      Buffer.from(`ENC(${value})`, 'utf8'),
    ),
    decryptString: vi.fn((buffer: Buffer) => {
      const text = buffer.toString('utf8')
      if (!text.startsWith('ENC(') || !text.endsWith(')')) {
        throw new Error('bad ciphertext')
      }
      return text.slice(4, -1)
    }),
    set: vi.fn((key: string, value: Record<string, unknown>) => {
      if (key === 'vaults') {
        data.vaults = value
      }
    }),
  }
})

vi.mock('electron', () => ({
  safeStorage: {
    isEncryptionAvailable: () => mocks.encryptionAvailable,
    getSelectedStorageBackend: () => 'gnome_libsecret',
    encryptString: mocks.encryptString,
    decryptString: mocks.decryptString,
  },
}))

vi.mock('electron-store', () => ({
  default: class {
    get(key: string) {
      return key === 'vaults' ? mocks.data.vaults : undefined
    }

    set(key: string, value: Record<string, unknown>) {
      mocks.set(key, value)
    }
  },
}))

vi.mock('../../../storage/providers/markdown/runtime/paths', () => ({
  getVaultPath: () => mocks.data.vault,
}))

describe('http cookies store encryption', () => {
  beforeEach(async () => {
    mocks.data.vault = '/vault'
    mocks.data.vaults = {}
    mocks.encryptionAvailable = true
    vi.clearAllMocks()
    const { resetHttpCookieStoreForTests } = await import('../store')
    resetHttpCookieStoreForTests()
  })

  it('isolates cookies and request opt-out between vaults', async () => {
    const { getHttpCookieJar } = await import('../store')
    mocks.data.vault = '/vault-one'
    const first = getHttpCookieJar()
    first.save('example.com', 'sid=first; Path=/')
    first.setEnabled(1, false)
    mocks.data.vault = '/vault-two'
    const second = getHttpCookieJar()
    expect(second.header('https://example.com/')).toBe('')
    expect(second.enabled(1)).toBe(true)
    second.save('example.com', 'sid=second; Path=/')
    mocks.data.vault = '/vault-one'
    expect(getHttpCookieJar().header('https://example.com/')).toBe('sid=first')
    expect(getHttpCookieJar().enabled(1)).toBe(false)
    expect(Object.keys(mocks.data.vaults)).toHaveLength(2)
  })

  it('persists cookies encrypted via safeStorage', async () => {
    const { getHttpCookieJar } = await import('../store')
    const jar = getHttpCookieJar()
    jar.save('example.com', 'sid=abc; Path=/')

    const values = Object.values(mocks.data.vaults)
    expect(values).toHaveLength(1)
    expect(typeof values[0]).toBe('string')
    expect(String(values[0])).toMatch(/^enc:/)
  })

  it('migrates legacy plaintext cookie state to encrypted storage on read', async () => {
    const { createHash } = await import('node:crypto')
    const path = await import('node:path')
    const key = createHash('sha256')
      .update(path.resolve('/vault'))
      .digest('hex')
    mocks.data.vaults = {
      [key]: { domains: ['legacy.example'], disabledRequests: [1] },
    }

    const { getHttpCookieJar } = await import('../store')
    const jar = getHttpCookieJar()
    expect(jar.enabled(1)).toBe(false)
    expect(typeof mocks.data.vaults[key]).toBe('string')
    expect(String(mocks.data.vaults[key])).toMatch(/^enc:/)
  })

  it('fails closed in memory without writing plaintext when encryption is unavailable', async () => {
    mocks.encryptionAvailable = false
    const { getHttpCookieJar } = await import('../store')
    const jar = getHttpCookieJar()
    jar.save('secret.example', 'sid=xyz; Path=/')

    expect(jar.header('https://secret.example/')).toBe('sid=xyz')
    expect(mocks.set).not.toHaveBeenCalled()
    expect(Object.keys(mocks.data.vaults)).toHaveLength(0)
  })
})
