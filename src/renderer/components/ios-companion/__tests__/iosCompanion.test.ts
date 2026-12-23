import { describe, expect, it } from 'vitest'
import {
  IOS_APP_STORE_URL,
  IOS_COMPANION_ANNOUNCEMENT_KEY,
  shouldShowIosCompanionAnnouncement,
} from '../constants'

describe('ios companion constants and eligibility', () => {
  it('uses the published App Store URL and announcement-id store key', () => {
    expect(IOS_APP_STORE_URL).toBe('https://apps.apple.com/app/id6850101128')
    expect(IOS_COMPANION_ANNOUNCEMENT_KEY).toBe(
      'announcements.iosCompanionV1Seen',
    )
  })

  it('hides the modal on non-macOS, auxiliary windows, or when already seen', () => {
    expect(
      shouldShowIosCompanionAnnouncement({
        isMac: false,
        isAuxiliaryWindow: false,
        alreadySeen: false,
        hasPriorSession: true,
        hasConfiguredVaultPath: true,
        snippetsTotal: 10,
      }),
    ).toBe(false)

    expect(
      shouldShowIosCompanionAnnouncement({
        isMac: true,
        isAuxiliaryWindow: true,
        alreadySeen: false,
        hasPriorSession: true,
        hasConfiguredVaultPath: true,
        snippetsTotal: 10,
      }),
    ).toBe(false)

    expect(
      shouldShowIosCompanionAnnouncement({
        isMac: true,
        isAuxiliaryWindow: false,
        alreadySeen: true,
        hasPriorSession: true,
        hasConfiguredVaultPath: true,
        snippetsTotal: 10,
      }),
    ).toBe(false)
  })

  it('hides the modal on a cold first start with an empty default vault', () => {
    expect(
      shouldShowIosCompanionAnnouncement({
        isMac: true,
        isAuxiliaryWindow: false,
        alreadySeen: false,
        hasPriorSession: false,
        hasConfiguredVaultPath: false,
        snippetsTotal: 0,
      }),
    ).toBe(false)
  })

  it('shows the modal on macOS for an existing session, configured vault, or non-empty vault', () => {
    expect(
      shouldShowIosCompanionAnnouncement({
        isMac: true,
        isAuxiliaryWindow: false,
        alreadySeen: false,
        hasPriorSession: true,
        hasConfiguredVaultPath: false,
        snippetsTotal: 0,
      }),
    ).toBe(true)

    expect(
      shouldShowIosCompanionAnnouncement({
        isMac: true,
        isAuxiliaryWindow: false,
        alreadySeen: false,
        hasPriorSession: false,
        hasConfiguredVaultPath: true,
        snippetsTotal: 0,
      }),
    ).toBe(true)

    expect(
      shouldShowIosCompanionAnnouncement({
        isMac: true,
        isAuxiliaryWindow: false,
        alreadySeen: false,
        hasPriorSession: false,
        hasConfiguredVaultPath: false,
        snippetsTotal: 1,
      }),
    ).toBe(true)
  })
})
