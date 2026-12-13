import type { CallToolResult } from '@modelcontextprotocol/server'
import { Buffer } from 'node:buffer'
import { BrowserWindow } from 'electron'
import { isBusyStorageError } from '../storageError'

export const CONTENT_LIMIT = 256 * 1024
export const RESULT_LIMIT = 2 * 1024 * 1024
export function failure(
  code: string,
  message: string,
  retryable = false,
  extra = {},
): CallToolResult {
  return {
    isError: true,
    content: [
      {
        type: 'text',
        text: JSON.stringify({ code, message, retryable, ...extra }),
      },
    ],
  }
}

export function result(
  value: unknown,
  oversizedMessage = 'Result JSON exceeds the 2 MiB limit.',
): CallToolResult {
  const text = JSON.stringify(value)
  if (Buffer.byteLength(text, 'utf8') > RESULT_LIMIT) {
    return failure('CONTENT_TOO_LARGE', oversizedMessage)
  }
  return { content: [{ type: 'text', text }] }
}

export function storageFailure(error: unknown): CallToolResult {
  if (isBusyStorageError(error)) {
    return failure(
      'STORAGE_BUSY',
      'Storage is temporarily busy. Retry in a moment.',
      true,
    )
  }

  const code = error instanceof Error ? error.message.split(':')[0] : ''
  switch (code) {
    case 'CONTENT_TOO_LARGE':
      return failure(
        code,
        'Combined item content exceeds the 256 KiB UTF-8 limit.',
      )
    case 'VAULT_HYDRATING':
    case 'CLOUD_FILE_NOT_DOWNLOADED':
      return failure(
        code,
        'Content is not locally available yet. Retry after download completes.',
        true,
      )
    case 'HISTORY_SNAPSHOT_UNAVAILABLE':
      return failure(
        code,
        'The saved history snapshot is unavailable. Inspect history in massCode.',
      )
    case 'UNSUPPORTED_BODY_TYPE':
      return failure(
        code,
        'Set a supported text bodyType before changing this request body.',
      )
    case 'HTTP_RUNTIME_UNAVAILABLE':
      return failure(
        code,
        'Resolve the saved runtime configuration in massCode before previewing.',
      )
    case 'CONFLICT':
      return failure(
        code,
        'The request changed. Read it again and reconcile your changes before retrying.',
      )
    case 'NAME_CONFLICT':
      return failure(code, 'An item with this name already exists.')
    case 'INVALID_NAME':
      return failure(code, 'The item name is invalid.')
    case 'RESERVED_NAME':
      return failure(code, 'This folder name is reserved by massCode.')
    case 'HTTP_REQUEST_NOT_FOUND':
    case 'NOTE_NOT_FOUND':
    case 'SNIPPET_NOT_FOUND':
      return failure('NOT_FOUND', 'Item not found.')
    case 'FOLDER_NOT_FOUND':
      return failure(
        'NOT_FOUND',
        'Folder not found. Use list_structure (notes, snippets) or list_http_collections (HTTP) to get folder IDs.',
      )
    default:
      return failure('STORAGE_ERROR', 'The storage operation failed.')
  }
}

export async function safely(
  operation: () => unknown | Promise<unknown>,
  oversizedMessage?: string,
): Promise<CallToolResult> {
  try {
    return result(await operation(), oversizedMessage)
  }
  catch (error) {
    return storageFailure(error)
  }
}

export function notifyStorageSynced(): void {
  // A closed window must not turn a completed write into a retryable failure.
  try {
    for (const window of BrowserWindow.getAllWindows()) {
      try {
        window.webContents.send('system:storage-synced')
      }
      catch {}
    }
  }
  catch {}
}
