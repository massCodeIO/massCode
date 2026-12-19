import type { EventCallback } from './types'
import type { Channel } from './types/ipc'
import process from 'node:process'
import { contextBridge, ipcRenderer } from 'electron'
import i18n from './i18n'
import { isAllowedIpcChannel } from './ipc/allowedChannels'
import { store } from './store'

function assertAllowedChannel(channel: unknown): asserts channel is Channel {
  if (!isAllowedIpcChannel(channel)) {
    throw new Error('Disallowed IPC channel')
  }
}

function isObjectWithKey(value: unknown, key: string): boolean {
  return (
    typeof value === 'object'
    && value !== null
    && Object.prototype.hasOwnProperty.call(value, key)
  )
}

function isProtectedPreferenceWrite(name: unknown, value?: unknown): boolean {
  if (typeof name !== 'string') {
    return true
  }

  if (
    name === 'api'
    || name === 'api.integrations.tokenHash'
    || name.startsWith('api.integrations.tokenHash.')
    || name === 'storage.rootPath'
    || name.startsWith('storage.rootPath.')
  ) {
    return true
  }

  if (name === 'api.integrations' && (value === undefined || isObjectWithKey(value, 'tokenHash'))) {
    return true
  }

  if (name === 'storage' && (value === undefined || isObjectWithKey(value, 'rootPath'))) {
    return true
  }

  return false
}

contextBridge.exposeInMainWorld('electron', {
  benchmark: {
    enabled: Boolean(process.env.MASSCODE_BENCHMARK_ROOT),
    record: (event: unknown) =>
      ipcRenderer.invoke('system:benchmark-event', event),
  },
  ipc: {
    on: (channel: Channel, cb: EventCallback) => {
      assertAllowedChannel(channel)
      return ipcRenderer.on(channel, cb)
    },
    send: (channel: Channel, data: any, cb: EventCallback) => {
      assertAllowedChannel(channel)
      ipcRenderer.send(channel, data)
      if (cb && typeof cb === 'function') {
        ipcRenderer.on(channel, cb)
      }
    },
    invoke: (channel: Channel, data: any) => {
      assertAllowedChannel(channel)
      return ipcRenderer.invoke(channel, data)
    },
    removeListener: (channel: Channel, cb: EventCallback) => {
      assertAllowedChannel(channel)
      return ipcRenderer.removeListener(channel, cb)
    },
    removeListeners: (channel: Channel) => {
      assertAllowedChannel(channel)
      return ipcRenderer.removeAllListeners(channel)
    },
  },
  store: {
    app: {
      get: <T = unknown>(name: string) => store.app.get(name) as T,
      set: (name: string, value: unknown) => store.app.set(name, value),
      delete: (name: string) => store.app.delete(name as any),
    },
    preferences: {
      get: <T = unknown>(name: string) => store.preferences.get(name) as T,
      set: (name: string, value: unknown) => {
        if (isProtectedPreferenceWrite(name, value)) {
          throw new Error('Protected preference key')
        }
        return store.preferences.set(name, value)
      },
      delete: (name: string) => {
        if (isProtectedPreferenceWrite(name)) {
          throw new Error('Protected preference key')
        }
        return store.preferences.delete(name as any)
      },
    },
    mathNotebook: {
      get: <T = unknown>(name: string) => store.mathNotebook.get(name) as T,
      set: (name: string, value: unknown) =>
        store.mathNotebook.set(name, value),
      delete: (name: string) => store.mathNotebook.delete(name as any),
    },
  },
  i18n: {
    t: (key: string, options?: any) => i18n.t(key, options),
  },
})
