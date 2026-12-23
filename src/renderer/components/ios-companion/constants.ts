export const IOS_APP_STORE_URL = 'https://apps.apple.com/app/id6850101128'
export const IOS_COMPANION_ANNOUNCEMENT_KEY = 'announcements.iosCompanionV1Seen'

export interface IosCompanionEligibilityInput {
  isMac: boolean
  isAuxiliaryWindow: boolean
  alreadySeen: boolean
  hasPriorSession: boolean
  hasConfiguredVaultPath: boolean
  snippetsTotal: number
}

export function shouldShowIosCompanionAnnouncement(
  input: IosCompanionEligibilityInput,
): boolean {
  if (!input.isMac || input.isAuxiliaryWindow || input.alreadySeen) {
    return false
  }

  return (
    input.hasPriorSession
    || input.hasConfiguredVaultPath
    || input.snippetsTotal > 0
  )
}
