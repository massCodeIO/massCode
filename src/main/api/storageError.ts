const STORAGE_ERROR_STATUS_BY_CODE: Record<string, number> = {
  CONFLICT: 409,
  CLOUD_FILE_NOT_DOWNLOADED: 503,
  FOLDER_NOT_FOUND: 404,
  HTTP_COLLECTION_INVALID: 400,
  HTTP_COLLECTION_ROOT_ONLY: 400,
  INVALID_CONTENT_ORDER: 400,
  INVALID_NAME: 400,
  NAME_CONFLICT: 409,
  NOTE_NOT_FOUND: 404,
  RESERVED_NAME: 400,
  SNIPPET_NOT_FOUND: 404,
  VAULT_HYDRATING: 503,
}

function parseStorageError(
  error: unknown,
): { code: string, message: string } | null {
  if (!(error instanceof Error)) {
    return null
  }

  const separatorIndex = error.message.indexOf(':')
  if (separatorIndex <= 0) {
    return null
  }

  return {
    code: error.message.slice(0, separatorIndex),
    message: error.message.slice(separatorIndex + 1).trim(),
  }
}

function hasBusyErrnoCode(error: unknown): boolean {
  const visited = new Set<unknown>()
  let current: unknown = error

  while (current instanceof Error && !visited.has(current)) {
    visited.add(current)

    if ((current as NodeJS.ErrnoException).code === 'EBUSY') {
      return true
    }

    current = current.cause
  }

  return false
}

function createStorageErrorResponse(code: number, message: string): never {
  return Response.json({ message }, { status: code }) as never
}

/** Map storage domain and transient filesystem errors to HTTP responses. */
export function mapStorageError(error: unknown): never {
  const parsedError = parseStorageError(error)

  if (hasBusyErrnoCode(error) || parsedError?.code === 'EBUSY') {
    const message
      = (parsedError?.code === 'EBUSY'
        ? parsedError.message
        : error instanceof Error
          ? error.message
          : '') || 'Storage is temporarily busy'

    return createStorageErrorResponse(503, message)
  }

  if (!parsedError) {
    return createStorageErrorResponse(500, 'Internal storage error')
  }

  if (Object.hasOwn(STORAGE_ERROR_STATUS_BY_CODE, parsedError.code)) {
    return createStorageErrorResponse(
      STORAGE_ERROR_STATUS_BY_CODE[parsedError.code],
      parsedError.message,
    )
  }

  return createStorageErrorResponse(
    500,
    parsedError.message || 'Internal storage error',
  )
}
