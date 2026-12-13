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

/** Check whether an error or its wrapped causes represent a transient EBUSY error. */
export function isBusyStorageError(error: unknown): boolean {
  const stack: unknown[] = [error]
  const visited = new Set<unknown>()

  while (stack.length > 0) {
    const current = stack.pop()
    if (!(current instanceof Error) || visited.has(current)) {
      continue
    }

    visited.add(current)

    if (
      (current as NodeJS.ErrnoException).code === 'EBUSY'
      || parseStorageError(current)?.code === 'EBUSY'
    ) {
      return true
    }

    if (current.cause !== undefined) {
      stack.push(current.cause)
    }

    if (current instanceof AggregateError) {
      stack.push(...current.errors)
    }
  }

  return false
}

function createStorageErrorResponse(code: number, message: string): never {
  return Response.json({ message }, { status: code }) as never
}

/** Map storage domain and transient filesystem errors to HTTP responses. */
export function mapStorageError(error: unknown): never {
  if (isBusyStorageError(error)) {
    return createStorageErrorResponse(503, 'Storage is temporarily busy')
  }

  const parsedError = parseStorageError(error)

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
