import { describe, expect, it } from 'vitest'
import { decodeJwt, formatRelativeDuration, SAMPLE_JWT } from '../jwt'

function encodeBase64Url(value: unknown): string {
  const json = typeof value === 'string' ? value : JSON.stringify(value)
  const bytes = new TextEncoder().encode(json)
  let binary = ''
  for (const byte of bytes)
    binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

function makeToken(header: unknown, payload: unknown, sig = 'sig'): string {
  return `${encodeBase64Url(header)}.${encodeBase64Url(payload)}.${sig}`
}

describe('jwt decoder', () => {
  it('decodes sample JWT with valid status before exp', () => {
    const result = decodeJwt(SAMPLE_JWT, 1_800_000_000 * 1000)
    expect(result.ok).toBe(true)
    if (!result.ok)
      return

    expect(result.data.algorithm).toBe('HS256')
    expect(result.data.type).toBe('JWT')
    expect(result.data.status).toBe('valid')
    expect(result.data.payload.name).toBe('Ada Lovelace')
    expect(result.data.timestamps.map(item => item.key)).toEqual(['iat', 'exp'])
  })

  it('strips Bearer prefix and handles UTF-8 claims', () => {
    const token = makeToken(
      { alg: 'RS256', typ: 'JWT' },
      { sub: '42', name: 'Привет мир 🚀' },
    )
    const result = decodeJwt(`  Bearer ${token}  `)
    expect(result.ok).toBe(true)
    if (!result.ok)
      return

    expect(result.data.payload.name).toBe('Привет мир 🚀')
    expect(result.data.status).toBe('noExpiry')
  })

  it('detects expired and notYetValid statuses deterministically', () => {
    const token = makeToken(
      { alg: 'HS256' },
      { nbf: 1000, exp: 2000 },
    )

    const beforeNbf = decodeJwt(token, 500 * 1000)
    expect(beforeNbf.ok && beforeNbf.data.status).toBe('notYetValid')

    const active = decodeJwt(token, 1500 * 1000)
    expect(active.ok && active.data.status).toBe('valid')

    const expired = decodeJwt(token, 2000 * 1000)
    expect(expired.ok && expired.data.status).toBe('expired')
  })

  it('returns structured errors for malformed tokens', () => {
    expect(decodeJwt('not-a-jwt')).toEqual({ ok: false, error: 'invalidFormat' })
    expect(decodeJwt('a.b')).toEqual({ ok: false, error: 'invalidFormat' })
    expect(decodeJwt('!!!.abc.sig')).toEqual({ ok: false, error: 'invalidBase64' })

    const badHeader = `${encodeBase64Url('not json')}.${encodeBase64Url({ sub: '1' })}.sig`
    expect(decodeJwt(badHeader)).toEqual({ ok: false, error: 'invalidHeaderJson' })

    const arrayPayload = makeToken({ alg: 'HS256' }, ['not', 'object'])
    expect(decodeJwt(arrayPayload)).toEqual({ ok: false, error: 'invalidPayloadJson' })
  })

  it('formats relative durations concisely', () => {
    expect(formatRelativeDuration(2)).toBe('now')
    expect(formatRelativeDuration(90)).toBe('in 1m 30s')
    expect(formatRelativeDuration(-7200)).toBe('2h ago')
  })
})
