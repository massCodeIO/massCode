import type { IpcMainEvent, IpcMainInvokeEvent, WebContents } from 'electron'
import { ipcMain } from 'electron'

export interface TrustedIpcContext {
  getMainWebContents: () => WebContents | null
  rendererUrl: string
}

export interface TrustedIpcOptions {
  mainWindowOnly?: boolean
}

const ALLOWED_EXTERNAL_PROTOCOLS = new Set(['https:', 'http:', 'mailto:'])

let context: TrustedIpcContext | null = null

export function normalizeRendererUrl(value: string): string | null {
  try {
    const url = new URL(value)
    url.hash = ''
    url.search = ''
    return url.toString()
  }
  catch {
    return null
  }
}

export function setTrustedIpcContext(next: TrustedIpcContext): void {
  context = next
}

export function resetTrustedIpcContext(): void {
  context = null
}

export function isTrustedIpcEvent(
  event: IpcMainEvent | IpcMainInvokeEvent | undefined,
  options?: TrustedIpcOptions,
): boolean {
  if (!context || !event) {
    return false
  }

  const expectedUrl = normalizeRendererUrl(context.rendererUrl)
  if (!expectedUrl) {
    return false
  }

  const sender = event.sender
  const senderFrame = event.senderFrame
  if (!sender || !senderFrame || senderFrame !== sender.mainFrame) {
    return false
  }

  if (normalizeRendererUrl(senderFrame.url) !== expectedUrl) {
    return false
  }

  if (options?.mainWindowOnly) {
    const mainWebContents = context.getMainWebContents()
    if (!mainWebContents || sender !== mainWebContents) {
      return false
    }
  }

  return true
}

export function handleTrustedIpc<T = any, R = any>(
  channel: string,
  handler: (event: IpcMainInvokeEvent, payload: T) => R | Promise<R>,
  options?: TrustedIpcOptions,
): void {
  ipcMain.handle(channel, (event: IpcMainInvokeEvent, payload: T) => {
    if (!isTrustedIpcEvent(event, options)) {
      throw new Error('Unauthorized IPC sender')
    }
    return handler(event, payload)
  })
}

export function onTrustedIpc<T = any>(
  channel: string,
  handler: (event: IpcMainEvent, payload: T) => void,
  options?: TrustedIpcOptions,
): void {
  ipcMain.on(channel, (event: IpcMainEvent, payload: T) => {
    if (!isTrustedIpcEvent(event, options)) {
      return
    }
    handler(event, payload)
  })
}

export function isAllowedExternalUrl(url: unknown): url is string {
  if (typeof url !== 'string' || !url.trim()) {
    return false
  }

  try {
    const parsed = new URL(url.trim())
    return ALLOWED_EXTERNAL_PROTOCOLS.has(parsed.protocol)
  }
  catch {
    return false
  }
}
