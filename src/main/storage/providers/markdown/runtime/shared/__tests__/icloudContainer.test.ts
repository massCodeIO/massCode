import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  getICloudContainerDocumentsPath,
  resolveICloudSyncStatus,
} from '../icloudContainer'

const HOME = '/Users/tester'
const CONTAINER_DOCS = getICloudContainerDocumentsPath(HOME)
const ICLOUD_DRIVE = path.join(HOME, 'Library', 'Mobile Documents', 'com~apple~CloudDocs')

describe('resolveICloudSyncStatus', () => {
  it('marks non-macOS platforms as unsupported', () => {
    expect(
      resolveICloudSyncStatus({
        platform: 'linux',
        homeDir: HOME,
        vaultPath: '/home/tester/massCode/markdown-vault',
        containerExists: true,
      }),
    ).toEqual({
      supported: false,
      containerExists: false,
      containerDocumentsPath: '',
      vaultLocation: 'other',
      suggestedTargetPath: '',
    })
  })

  it('detects a vault at the system iCloud container root', () => {
    const status = resolveICloudSyncStatus({
      platform: 'darwin',
      homeDir: HOME,
      vaultPath: CONTAINER_DOCS,
      containerExists: true,
    })

    expect(status).toEqual({
      supported: true,
      containerExists: true,
      containerDocumentsPath: CONTAINER_DOCS,
      vaultLocation: 'icloud-container',
      suggestedTargetPath: path.join(CONTAINER_DOCS, 'vault'),
    })
  })

  it('detects a vault inside a subfolder of the system iCloud container', () => {
    const status = resolveICloudSyncStatus({
      platform: 'darwin',
      homeDir: HOME,
      vaultPath: path.join(CONTAINER_DOCS, 'my-vault'),
      containerExists: true,
    })

    expect(status.vaultLocation).toBe('icloud-container')
    expect(status.suggestedTargetPath).toBe(path.join(CONTAINER_DOCS, 'my-vault'))
  })

  it('detects a vault in a custom iCloud Drive folder', () => {
    const status = resolveICloudSyncStatus({
      platform: 'darwin',
      homeDir: HOME,
      vaultPath: path.join(ICLOUD_DRIVE, 'massCode'),
      containerExists: true,
    })

    expect(status.vaultLocation).toBe('icloud-custom')
    expect(status.suggestedTargetPath).toBe(path.join(CONTAINER_DOCS, 'massCode'))
  })

  it('detects a deeply nested vault inside iCloud Drive', () => {
    const status = resolveICloudSyncStatus({
      platform: 'darwin',
      homeDir: HOME,
      vaultPath: path.join(ICLOUD_DRIVE, 'Apps', 'notes-vault'),
      containerExists: false,
    })

    expect(status.containerExists).toBe(false)
    expect(status.vaultLocation).toBe('icloud-custom')
    expect(status.suggestedTargetPath).toBe(
      path.join(CONTAINER_DOCS, 'notes-vault'),
    )
  })

  it('classifies a local vault outside iCloud Drive as other', () => {
    const status = resolveICloudSyncStatus({
      platform: 'darwin',
      homeDir: HOME,
      vaultPath: path.join(HOME, 'massCode', 'markdown-vault'),
      containerExists: true,
    })

    expect(status.vaultLocation).toBe('other')
    expect(status.suggestedTargetPath).toBe(
      path.join(CONTAINER_DOCS, 'markdown-vault'),
    )
  })

  it('falls back to vault folder name when basename is Documents or empty', () => {
    const rootStatus = resolveICloudSyncStatus({
      platform: 'darwin',
      homeDir: HOME,
      vaultPath: '/',
      containerExists: true,
    })
    const documentsStatus = resolveICloudSyncStatus({
      platform: 'darwin',
      homeDir: HOME,
      vaultPath: path.join(HOME, 'Documents'),
      containerExists: true,
    })

    expect(rootStatus.suggestedTargetPath).toBe(path.join(CONTAINER_DOCS, 'vault'))
    expect(documentsStatus.suggestedTargetPath).toBe(
      path.join(CONTAINER_DOCS, 'vault'),
    )
  })
})
