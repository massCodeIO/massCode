import type { CookieState } from './jar'
import { Buffer } from 'node:buffer'
import { createHash } from 'node:crypto'
import path from 'node:path'
import process from 'node:process'
import { safeStorage } from 'electron'
import Store from 'electron-store'
import { getVaultPath } from '../../storage/providers/markdown/runtime/paths'
import { isSafeStorageUsable } from '../../store/module/httpSecretsAvailability'
import { HttpCookieJar } from './jar'

const ENCRYPTED_PREFIX = 'enc:'

let storage: Store<{ vaults: Record<string, CookieState | string> }> | undefined
const listeners = new Set<() => void>()
export function onHttpCookiesChanged(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
const jars = new Map<string, HttpCookieJar>()

function isEncryptionUsable(): boolean {
  try {
    const backend
      = process.platform === 'linux'
        ? safeStorage.getSelectedStorageBackend()
        : undefined
    return isSafeStorageUsable({
      backend,
      encryptionAvailable: safeStorage.isEncryptionAvailable(),
      platform: process.platform,
    })
  }
  catch {
    return false
  }
}

function persistCookieState(
  storeInstance: Store<{ vaults: Record<string, CookieState | string> }>,
  key: string,
  state: CookieState,
): void {
  if (!isEncryptionUsable()) {
    return
  }

  const encrypted = `${ENCRYPTED_PREFIX}${safeStorage.encryptString(JSON.stringify(state)).toString('base64')}`
  storeInstance.set('vaults', {
    ...storeInstance.get('vaults'),
    [key]: encrypted,
  })
}

function readCookieState(
  storeInstance: Store<{ vaults: Record<string, CookieState | string> }>,
  key: string,
): CookieState | undefined {
  const raw = storeInstance.get('vaults')[key]
  if (!raw) {
    return undefined
  }

  if (typeof raw === 'string') {
    if (!raw.startsWith(ENCRYPTED_PREFIX) || !isEncryptionUsable()) {
      return undefined
    }
    try {
      const decrypted = safeStorage.decryptString(
        Buffer.from(raw.slice(ENCRYPTED_PREFIX.length), 'base64'),
      )
      const parsed = JSON.parse(decrypted) as CookieState
      return parsed && typeof parsed === 'object' ? parsed : undefined
    }
    catch {
      return undefined
    }
  }

  if (typeof raw === 'object') {
    // Legacy plaintext migration: re-persist encrypted when safeStorage is usable.
    if (isEncryptionUsable()) {
      persistCookieState(storeInstance, key, raw)
    }
    return raw
  }

  return undefined
}

export function getHttpCookieJar() {
  const key = createHash('sha256')
    .update(path.resolve(getVaultPath()))
    .digest('hex')
  let jar = jars.get(key)
  if (!jar) {
    storage ??= new Store({
      name: 'http-cookies',
      cwd: 'v2',
      defaults: { vaults: {} },
    })
    const saved = readCookieState(storage, key)
    jar = new HttpCookieJar(saved, (state) => {
      persistCookieState(storage!, key, state)
      listeners.forEach(listener => listener())
    })
    jars.set(key, jar)
  }
  return jar
}

export function resetHttpCookieStoreForTests(): void {
  jars.clear()
  storage = undefined
}
