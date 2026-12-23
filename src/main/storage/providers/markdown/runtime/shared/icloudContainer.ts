import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import fs from 'fs-extra'

export type ICloudVaultLocation = 'icloud-container' | 'icloud-custom' | 'other'

export interface ICloudSyncStatus {
  supported: boolean
  containerExists: boolean
  containerDocumentsPath: string
  vaultLocation: ICloudVaultLocation
  suggestedTargetPath: string
}

export const IOS_ICLOUD_CONTAINER_DIR = 'iCloud~io~masscode~ios'
export const ICLOUD_DRIVE_DIR = 'com~apple~CloudDocs'

export interface ResolveICloudSyncStatusOptions {
  platform: NodeJS.Platform
  homeDir: string
  vaultPath: string
  containerExists: boolean
}

function isSameOrInside(parentPath: string, candidatePath: string): boolean {
  const relative = path.relative(parentPath, candidatePath)
  return (
    relative === ''
    || (!relative.startsWith('..') && !path.isAbsolute(relative))
  )
}

function getSuggestedVaultFolderName(normalizedVaultPath: string): string {
  const baseName = path.basename(normalizedVaultPath).trim()
  if (
    !baseName
    || baseName === '.'
    || baseName === '..'
    || baseName === path.sep
    || baseName === 'Documents'
  ) {
    return 'vault'
  }
  return baseName
}

export function getICloudContainerDocumentsPath(homeDir: string): string {
  return path.join(
    homeDir,
    'Library',
    'Mobile Documents',
    IOS_ICLOUD_CONTAINER_DIR,
    'Documents',
  )
}

export function resolveICloudSyncStatus(
  options: ResolveICloudSyncStatusOptions,
): ICloudSyncStatus {
  if (options.platform !== 'darwin') {
    return {
      supported: false,
      containerExists: false,
      containerDocumentsPath: '',
      vaultLocation: 'other',
      suggestedTargetPath: '',
    }
  }

  const containerDocumentsPath = getICloudContainerDocumentsPath(options.homeDir)
  const icloudDriveRoot = path.join(
    options.homeDir,
    'Library',
    'Mobile Documents',
    ICLOUD_DRIVE_DIR,
  )
  const normalizedVaultPath = path.resolve(options.vaultPath)

  let vaultLocation: ICloudVaultLocation = 'other'
  if (isSameOrInside(containerDocumentsPath, normalizedVaultPath)) {
    vaultLocation = 'icloud-container'
  }
  else if (isSameOrInside(icloudDriveRoot, normalizedVaultPath)) {
    vaultLocation = 'icloud-custom'
  }

  const suggestedTargetPath = path.join(
    containerDocumentsPath,
    getSuggestedVaultFolderName(normalizedVaultPath),
  )

  return {
    supported: true,
    containerExists: options.containerExists,
    containerDocumentsPath,
    vaultLocation,
    suggestedTargetPath,
  }
}

export function getICloudSyncStatus(vaultPath: string): ICloudSyncStatus {
  if (process.platform !== 'darwin') {
    return resolveICloudSyncStatus({
      platform: process.platform,
      homeDir: '',
      vaultPath,
      containerExists: false,
    })
  }

  const homeDir = os.homedir()
  const containerDocumentsPath = getICloudContainerDocumentsPath(homeDir)

  return resolveICloudSyncStatus({
    platform: process.platform,
    homeDir,
    vaultPath,
    containerExists: fs.pathExistsSync(containerDocumentsPath),
  })
}
