import { httpRuntimeNavigation } from '@/composables/spaces/http/runtimeNavigation'
import { ipc } from '@/electron'

const LEAVE_FLUSH_TIMEOUT_MS = 10_000

async function flushBestEffort(flushTasks: Array<() => Promise<void>>) {
  if (!flushTasks.length) {
    return
  }

  let timeoutId: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<void>((resolve) => {
    timeoutId = setTimeout(() => {
      console.warn('Timed out waiting to flush pending writes on leave')
      resolve()
    }, LEAVE_FLUSH_TIMEOUT_MS)
  })

  const flushes = Promise.allSettled(
    flushTasks.map(task => Promise.resolve().then(task)),
  ).then((results) => {
    for (const result of results) {
      if (result.status === 'rejected') {
        console.error('Failed to flush pending writes on leave:', result.reason)
      }
    }
  })

  try {
    await Promise.race([flushes, timeout])
  }
  finally {
    if (timeoutId !== undefined) {
      clearTimeout(timeoutId)
    }
  }
}

export function registerLifecycleListener(
  ...flushTasks: Array<() => Promise<void>>
) {
  ipc.on('system:confirm-leave', async (_, payload: { id: number }) => {
    let allowed = false
    try {
      if (await httpRuntimeNavigation.confirmLeave()) {
        allowed = true
        await flushBestEffort(flushTasks)
      }
    }
    catch {
      // allowed остаётся false, если confirmLeave() завершился ошибкой.
    }
    finally {
      ipc.send('system:confirm-leave-result', { id: payload.id, allowed })
    }
  })
}
