import { afterEach, describe, expect, it } from 'vitest'
import { isAllowedIpcChannel } from '../allowedChannels'
import {
  isAllowedExternalUrl,
  isTrustedIpcEvent,
  resetTrustedIpcContext,
  setTrustedIpcContext,
} from '../trustedSender'

describe('trustedSender', () => {
  afterEach(() => {
    resetTrustedIpcContext()
  })

  it('validates allowed external URL schemes', () => {
    expect(isAllowedExternalUrl('https://example.com/path')).toBe(true)
    expect(isAllowedExternalUrl('http://localhost:3000')).toBe(true)
    expect(isAllowedExternalUrl('mailto:user@example.com')).toBe(true)
    expect(isAllowedExternalUrl('file:///etc/passwd')).toBe(false)
    expect(isAllowedExternalUrl('smb://attacker/share')).toBe(false)
    expect(isAllowedExternalUrl('javascript:alert(1)')).toBe(false)
    expect(isAllowedExternalUrl('ms-msdt:/id PCWDiagnostic')).toBe(false)
    expect(isAllowedExternalUrl('')).toBe(false)
    expect(isAllowedExternalUrl(123)).toBe(false)
  })

  it('allows only main-frame trusted URLs and enforces mainWindowOnly', () => {
    const mainFrame = { url: 'http://localhost:5177/#/notes' }
    const mainWebContents = { mainFrame }
    const secondaryFrame = { url: 'http://localhost:5177/#/http-console' }
    const secondaryWebContents = { mainFrame: secondaryFrame }

    setTrustedIpcContext({
      getMainWebContents: () => mainWebContents as any,
      rendererUrl: 'http://localhost:5177',
    })

    expect(
      isTrustedIpcEvent(
        { sender: mainWebContents, senderFrame: mainFrame } as any,
        { mainWindowOnly: true },
      ),
    ).toBe(true)

    expect(
      isTrustedIpcEvent(
        { sender: secondaryWebContents, senderFrame: secondaryFrame } as any,
        { mainWindowOnly: true },
      ),
    ).toBe(false)

    expect(
      isTrustedIpcEvent(
        { sender: secondaryWebContents, senderFrame: secondaryFrame } as any,
        { mainWindowOnly: false },
      ),
    ).toBe(true)

    expect(
      isTrustedIpcEvent({
        sender: mainWebContents,
        senderFrame: { url: 'https://evil.example/' },
      } as any),
    ).toBe(false)

    expect(
      isTrustedIpcEvent({
        sender: mainWebContents,
        senderFrame: { url: 'http://localhost:5177/' },
      } as any),
    ).toBe(false)
  })
})

describe('isAllowedIpcChannel', () => {
  it('allows known channels and rejects unknown or arbitrary channels', () => {
    expect(isAllowedIpcChannel('system:open-external')).toBe(true)
    expect(isAllowedIpcChannel('system:ai:start')).toBe(true)
    expect(isAllowedIpcChannel('system:global-picker:open')).toBe(true)
    expect(isAllowedIpcChannel('spaces:http:cookies:read')).toBe(true)
    expect(isAllowedIpcChannel('spaces:http:terminal:create')).toBe(true)
    expect(isAllowedIpcChannel('spaces:http:console:detach')).toBe(true)
    expect(isAllowedIpcChannel('theme:list')).toBe(true)
    expect(isAllowedIpcChannel('fs:assets')).toBe(true)
    expect(isAllowedIpcChannel('evil:arbitrary')).toBe(false)
    expect(isAllowedIpcChannel('system:ai:unknown')).toBe(false)
    expect(isAllowedIpcChannel('')).toBe(false)
    expect(isAllowedIpcChannel(null)).toBe(false)
  })
})
