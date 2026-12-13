import { describe, expect, it } from 'vitest'
import { PartialCreateError } from '../../storage/partialCreateError'
import { mapStorageError } from '../storageError'

async function callMapStorageError(error: unknown) {
  const response = mapStorageError(error) as unknown as Response
  return {
    body: await response.json(),
    status: response.status,
  }
}

describe('mapStorageError', () => {
  it('maps ErrnoException with EBUSY code to 503 even without EBUSY prefix', async () => {
    const error = Object.assign(new Error('resource busy or locked'), {
      code: 'EBUSY',
    })

    expect(await callMapStorageError(error)).toEqual({
      body: { message: 'Storage is temporarily busy' },
      status: 503,
    })
  })

  it('maps ErrnoException with EBUSY code and prefix to 503 without leaking paths', async () => {
    const error = Object.assign(
      new Error('EBUSY: resource busy or locked, open /tmp/a.md'),
      { code: 'EBUSY' },
    )

    expect(await callMapStorageError(error)).toEqual({
      body: { message: 'Storage is temporarily busy' },
      status: 503,
    })
  })

  it('maps EBUSY error message without errno property to 503', async () => {
    expect(await callMapStorageError(new Error('EBUSY: file locked'))).toEqual({
      body: { message: 'Storage is temporarily busy' },
      status: 503,
    })
  })

  it('maps PartialCreateError wrapping EBUSY cause to 503', async () => {
    const cause = Object.assign(new Error('resource busy'), { code: 'EBUSY' })

    expect(await callMapStorageError(new PartialCreateError(1, cause))).toEqual(
      {
        body: { message: 'Storage is temporarily busy' },
        status: 503,
      },
    )
  })

  it('maps AggregateError containing EBUSY error to 503', async () => {
    const error = new AggregateError(
      [Object.assign(new Error('resource busy'), { code: 'EBUSY' })],
      'multiple errors',
    )

    expect(await callMapStorageError(error)).toEqual({
      body: { message: 'Storage is temporarily busy' },
      status: 503,
    })
  })

  it('handles cyclic error causes without hanging', async () => {
    const first = new Error('outer failure') as Error & { cause?: unknown }
    const second = new Error('inner failure') as Error & { cause?: unknown }
    first.cause = second
    second.cause = first

    expect(await callMapStorageError(first)).toEqual({
      body: { message: 'Internal storage error' },
      status: 500,
    })
  })

  it.each([
    ['VAULT_HYDRATING: hydrating', 503, 'hydrating'],
    ['CLOUD_FILE_NOT_DOWNLOADED: pending', 503, 'pending'],
    ['NAME_CONFLICT: duplicate', 409, 'duplicate'],
    ['CONFLICT: stale revision', 409, 'stale revision'],
    ['FOLDER_NOT_FOUND: missing folder', 404, 'missing folder'],
    ['SNIPPET_NOT_FOUND: missing snippet', 404, 'missing snippet'],
    ['NOTE_NOT_FOUND: missing note', 404, 'missing note'],
    ['INVALID_NAME: bad name', 400, 'bad name'],
    ['RESERVED_NAME: reserved', 400, 'reserved'],
    ['INVALID_CONTENT_ORDER: bad order', 400, 'bad order'],
    ['HTTP_COLLECTION_INVALID: invalid', 400, 'invalid'],
    ['HTTP_COLLECTION_ROOT_ONLY: root only', 400, 'root only'],
  ])('maps %s to %s', async (message, expectedCode, expectedMessage) => {
    expect(await callMapStorageError(new Error(message))).toEqual({
      body: { message: expectedMessage },
      status: expectedCode,
    })
  })

  it.each([
    [new Error('UNEXPECTED: failure'), 'failure'],
    [new Error('plain error without code'), 'Internal storage error'],
    ['non-error', 'Internal storage error'],
  ])('maps %s to 500', async (error, expectedMessage) => {
    expect(await callMapStorageError(error)).toEqual({
      body: { message: expectedMessage },
      status: 500,
    })
  })
})
