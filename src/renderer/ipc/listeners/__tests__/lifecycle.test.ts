import { afterEach, describe, expect, it, vi } from 'vitest'

async function setup(confirmLeaveImpl: () => Promise<boolean> = async () => true) {
  vi.resetModules()
  vi.useFakeTimers()

  const handlers = new Map<string, (...args: any[]) => Promise<void>>()
  const send = vi.fn()
  const confirmLeave = vi.fn(confirmLeaveImpl)

  vi.doMock('@/electron', () => ({
    ipc: {
      on: vi.fn((channel: string, handler: (...args: any[]) => Promise<void>) => {
        handlers.set(channel, handler)
      }),
      send,
    },
  }))
  vi.doMock('@/composables/spaces/http/runtimeNavigation', () => ({
    httpRuntimeNavigation: { confirmLeave },
  }))

  const { registerLifecycleListener } = await import('../lifecycle')
  return {
    registerLifecycleListener,
    handlers,
    send,
    confirmLeave,
  }
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.clearAllTimers()
  vi.useRealTimers()
})

describe('registerLifecycleListener', () => {
  it('runs all flush tasks concurrently and allows leave when confirmLeave returns true', async () => {
    const context = await setup(async () => true)
    let resolveFirst!: () => void
    const first = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveFirst = resolve
        }),
    )
    const second = vi.fn(async () => {})

    context.registerLifecycleListener(first, second)
    const listener = context.handlers.get('system:confirm-leave')!
    const pending = listener(undefined, { id: 7 })

    await vi.advanceTimersByTimeAsync(0)
    expect(first).toHaveBeenCalledOnce()
    expect(second).toHaveBeenCalledOnce()
    expect(context.send).not.toHaveBeenCalled()

    resolveFirst()
    await pending

    expect(vi.getTimerCount()).toBe(0)
    expect(context.send).toHaveBeenCalledExactlyOnceWith(
      'system:confirm-leave-result',
      { id: 7, allowed: true },
    )
  })

  it('skips flush tasks and denies leave when confirmLeave returns false or throws', async () => {
    for (const impl of [
      async () => false,
      async () => {
        throw new Error('guard error')
      },
    ]) {
      const context = await setup(impl)
      const flush = vi.fn(async () => {})

      context.registerLifecycleListener(flush)
      await context.handlers.get('system:confirm-leave')!(undefined, { id: 9 })

      expect(flush).not.toHaveBeenCalled()
      expect(context.send).toHaveBeenCalledExactlyOnceWith(
        'system:confirm-leave-result',
        { id: 9, allowed: false },
      )
    }
  })

  it('treats flush errors as best-effort and still allows leave', async () => {
    const context = await setup(async () => true)
    vi.spyOn(console, 'error').mockImplementation(() => {})

    const syncThrow = vi.fn(() => {
      throw new Error('sync failure')
    })
    const asyncReject = vi.fn(async () => {
      throw new Error('async failure')
    })
    let resolveSlow!: () => void
    const slowSuccess = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveSlow = resolve
        }),
    )

    context.registerLifecycleListener(syncThrow, asyncReject, slowSuccess)
    const pending = context.handlers.get('system:confirm-leave')!(undefined, {
      id: 11,
    })

    await vi.advanceTimersByTimeAsync(0)
    expect(slowSuccess).toHaveBeenCalledOnce()
    expect(context.send).not.toHaveBeenCalled()

    resolveSlow()
    await pending

    expect(context.send).toHaveBeenCalledExactlyOnceWith(
      'system:confirm-leave-result',
      { id: 11, allowed: true },
    )
  })

  it('unblocks leave after the 10s timeout when a flush task hangs', async () => {
    const context = await setup(async () => true)
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const hanging = vi.fn(() => new Promise<void>(() => {}))
    const fast = vi.fn(async () => {})

    context.registerLifecycleListener(hanging, fast)
    const pending = context.handlers.get('system:confirm-leave')!(undefined, {
      id: 15,
    })

    await vi.advanceTimersByTimeAsync(9999)
    expect(context.send).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(1)
    await pending

    expect(warn).toHaveBeenCalledOnce()
    expect(fast).toHaveBeenCalledOnce()
    expect(context.send).toHaveBeenCalledExactlyOnceWith(
      'system:confirm-leave-result',
      { id: 15, allowed: true },
    )
  })
})
