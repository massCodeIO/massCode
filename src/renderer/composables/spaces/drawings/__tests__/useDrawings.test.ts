import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, nextTick, ref } from 'vue'

const invoke = vi.fn()
const appStore = new Map<string, unknown>()
const markPersistedStorageMutation = vi.fn()
const markUserEdit = vi.fn()
const routerPush = vi.fn()

vi.stubGlobal('ref', ref)
vi.stubGlobal('computed', computed)
vi.stubGlobal('nextTick', nextTick)

vi.mock('@/electron', () => ({
  ipc: {
    invoke,
  },
  store: {
    app: {
      get: (key: string) => appStore.get(key),
      set: (key: string, value: unknown) => appStore.set(key, value),
    },
  },
}))

vi.mock('@/router', () => ({
  router: {
    push: routerPush,
  },
  RouterName: {
    drawingsSpace: 'drawings-space',
  },
}))

vi.mock('@/composables/useDonations', () => ({
  useDonations: () => ({
    incrementCreated: vi.fn(),
  }),
}))

vi.mock('@/composables/useStorageMutation', () => ({
  markPersistedStorageMutation,
  markUserEdit,
}))

describe('useDrawings', () => {
  const drawing = {
    id: 'Sketch',
    name: 'Sketch',
    createdAt: 1,
    updatedAt: 1,
  }
  const otherDrawing = {
    id: 'Other',
    name: 'Other',
    createdAt: 1,
    updatedAt: 1,
  }
  const emptyContent = '{"type":"excalidraw","elements":[]}'
  const otherContent = '{"type":"excalidraw","elements":[{"id":"other"}]}'
  const updatedContent = '{"type":"excalidraw","elements":[{"id":"shape"}]}'

  beforeEach(() => {
    vi.resetModules()
    vi.clearAllMocks()
    appStore.clear()
    vi.stubGlobal('window', {
      dispatchEvent: vi.fn(),
    })
    vi.stubGlobal(
      'CustomEvent',
      class {
        detail: unknown
        type: string

        constructor(type: string, init?: { detail?: unknown }) {
          this.type = type
          this.detail = init?.detail
        }
      },
    )
  })

  it('keeps active drawing content current while an IPC save is pending', async () => {
    let resolveWrite: ((value: { updatedAt: number }) => void) | undefined

    invoke.mockImplementation((channel: string) => {
      if (channel === 'spaces:drawings:list') {
        return Promise.resolve([drawing])
      }

      if (channel === 'spaces:drawings:read') {
        return Promise.resolve(emptyContent)
      }

      if (channel === 'spaces:drawings:write') {
        return new Promise<{ updatedAt: number }>((resolve) => {
          resolveWrite = resolve
        })
      }

      return Promise.resolve(null)
    })

    const { useDrawings } = await import('../useDrawings')
    const drawings = useDrawings()

    await drawings.init()

    expect(drawings.activeDrawingContent.value).toBe(emptyContent)

    const savePromise = drawings.saveDrawingContent(drawing.id, updatedContent)

    expect(drawings.activeDrawingContent.value).toBe(updatedContent)
    expect(markUserEdit).toHaveBeenCalledTimes(1)

    resolveWrite?.({ updatedAt: 2 })
    await savePromise

    expect(drawings.activeDrawingContent.value).toBe(updatedContent)
  })

  it('uses pending content when a drawing is reselected before its save finishes', async () => {
    let resolveWrite: ((value: { updatedAt: number }) => void) | undefined
    const savedContentById: Record<string, string> = {
      [drawing.id]: emptyContent,
      [otherDrawing.id]: otherContent,
    }

    invoke.mockImplementation((channel: string, payload?: { id?: string }) => {
      if (channel === 'spaces:drawings:list') {
        return Promise.resolve([drawing, otherDrawing])
      }

      if (channel === 'spaces:drawings:read' && payload?.id) {
        return Promise.resolve(savedContentById[payload.id])
      }

      if (channel === 'spaces:drawings:write') {
        return new Promise<{ updatedAt: number }>((resolve) => {
          resolveWrite = resolve
        })
      }

      return Promise.resolve(null)
    })

    const { useDrawings } = await import('../useDrawings')
    const drawings = useDrawings()

    await drawings.init()

    const savePromise = drawings.saveDrawingContent(drawing.id, updatedContent)

    await drawings.selectDrawing(otherDrawing.id)
    await drawings.selectDrawing(drawing.id)

    expect(drawings.activeDrawingContent.value).toBe(updatedContent)

    savedContentById[drawing.id] = updatedContent
    resolveWrite?.({ updatedAt: 2 })
    await savePromise
  })

  it('serializes rapid writes per drawing and flushes pending canvas debounce', async () => {
    const callOrder: string[] = []
    const resolvers: Array<() => void> = []

    invoke.mockImplementation((channel: string, payload?: { content?: string }) => {
      if (channel === 'spaces:drawings:list') {
        return Promise.resolve([drawing])
      }
      if (channel === 'spaces:drawings:read') {
        return Promise.resolve(emptyContent)
      }
      if (channel === 'spaces:drawings:write') {
        callOrder.push(`start:${payload?.content}`)
        return new Promise<{ updatedAt: number }>((resolve) => {
          resolvers.push(() => {
            callOrder.push(`end:${payload?.content}`)
            resolve({ updatedAt: 2 })
          })
        })
      }
      return Promise.resolve(null)
    })

    const { useDrawings } = await import('../useDrawings')
    const drawings = useDrawings()
    await drawings.init()

    const first = drawings.saveDrawingContent(drawing.id, 'v1')
    const second = drawings.saveDrawingContent(drawing.id, 'v2')
    const third = drawings.saveDrawingContent(drawing.id, 'v3')
    await Promise.resolve()

    expect(callOrder).toEqual(['start:v1'])
    resolvers.shift()?.()
    await vi.waitFor(() => {
      expect(callOrder).toEqual(['start:v1', 'end:v1', 'start:v3'])
    })
    resolvers.shift()?.()
    await Promise.all([first, second, third])
    expect(callOrder).toEqual(['start:v1', 'end:v1', 'start:v3', 'end:v3'])

    const canvasFlusher = vi.fn(() => {
      void drawings.saveDrawingContent(drawing.id, 'flushed')
    })
    drawings.registerCanvasSaveFlusher(canvasFlusher)
    drawings.setCanvasSavePending(true)
    expect(drawings.hasBusyDrawingUpdates()).toBe(true)

    const flushing = drawings.flushPendingDrawingWrites()
    expect(canvasFlusher).toHaveBeenCalledOnce()
    await vi.waitFor(() => {
      expect(resolvers.length).toBe(1)
    })
    resolvers.shift()?.()
    await flushing
    drawings.setCanvasSavePending(false)
    expect(drawings.hasBusyDrawingUpdates()).toBe(false)
  })

  it('clears activeDrawingContent on eviction and ignores stale reload reads', async () => {
    invoke.mockImplementation((channel: string) => {
      if (channel === 'spaces:drawings:list') {
        return Promise.resolve([drawing, otherDrawing])
      }
      return Promise.resolve(emptyContent)
    })

    const { useDrawings } = await import('../useDrawings')
    const drawings = useDrawings()
    await drawings.init()
    expect(drawings.activeDrawingContent.value).toBe(emptyContent)

    invoke.mockImplementation((channel: string) => {
      if (channel === 'spaces:drawings:list') {
        return Promise.resolve([drawing, otherDrawing])
      }
      if (channel === 'spaces:drawings:read') {
        return Promise.resolve(null)
      }
      return Promise.resolve(null)
    })
    await drawings.reloadFromDisk()
    expect(drawings.activeDrawingContent.value).toBeNull()

    let resolveStaleRead: ((value: string | null) => void) | undefined
    invoke.mockImplementation((channel: string) => {
      if (channel === 'spaces:drawings:list') {
        return Promise.resolve([drawing, otherDrawing])
      }
      if (channel === 'spaces:drawings:read') {
        return new Promise<string | null>((resolve) => {
          resolveStaleRead = resolve
        })
      }
      return Promise.resolve(null)
    })
    const staleReload = drawings.reloadFromDisk()
    await vi.waitFor(() => {
      expect(resolveStaleRead).toBeTypeOf('function')
    })

    invoke.mockImplementation((channel: string) => {
      if (channel === 'spaces:drawings:list') {
        return Promise.resolve([drawing, otherDrawing])
      }
      if (channel === 'spaces:drawings:read') {
        return Promise.resolve(otherContent)
      }
      return Promise.resolve(null)
    })
    await drawings.selectDrawing(otherDrawing.id)
    resolveStaleRead?.(updatedContent)
    await staleReload

    expect(drawings.activeDrawingId.value).toBe(otherDrawing.id)
    expect(drawings.activeDrawingContent.value).toBe(otherContent)
  })
})
