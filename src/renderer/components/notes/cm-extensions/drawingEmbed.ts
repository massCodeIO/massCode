import {
  sanitizeSvgElement,
  stripUnsafeDrawingElements,
} from '@/components/drawings/drawingSecurity'
import { DRAWINGS_CHANGED_EVENT } from '@/composables'
import { i18n, ipc } from '@/electron'
import { openDrawingTarget } from '@/ipc/listeners/deepLinks'

export const DRAWING_EMBED_URL_PREFIX = 'masscode://drawing/'

// Rendered SVG markup keyed by `${drawingId}|${theme}`. exportToSvg is
// expensive (font loading, layout) and CodeMirror re-creates widgets every
// time the selection enters/leaves an embed range, so cache aggressively
// and invalidate on drawing changes.
const svgCache = new Map<string, string>()
interface InFlightRender {
  generation: number
  promise: Promise<string | null>
}

const inFlightRenders = new Map<string, InFlightRender>()
let cacheGeneration = 0

let excalidrawModule: Promise<typeof import('@excalidraw/excalidraw')> | null
  = null

function loadExcalidraw() {
  excalidrawModule ??= import('@excalidraw/excalidraw')
  return excalidrawModule
}

function invalidateDrawingEmbedCache(drawingId?: string) {
  cacheGeneration += 1

  if (!drawingId) {
    svgCache.clear()
    return
  }

  for (const key of svgCache.keys()) {
    if (key.startsWith(`${drawingId}|`)) {
      svgCache.delete(key)
    }
  }
}

// Drawings saved/renamed/deleted inside the app dispatch this event;
// external vault changes arrive via the storage-synced IPC broadcast.
window.addEventListener(DRAWINGS_CHANGED_EVENT, (event) => {
  const id = (event as CustomEvent<{ id?: string }>).detail?.id
  invalidateDrawingEmbedCache(id)
})

ipc.on('system:storage-synced', () => {
  invalidateDrawingEmbedCache()
})

export function getDrawingIdFromUrl(url: string): string | null {
  if (!url.startsWith(DRAWING_EMBED_URL_PREFIX)) {
    return null
  }

  const rawId = url.slice(DRAWING_EMBED_URL_PREFIX.length)

  try {
    return decodeURIComponent(rawId)
  }
  catch {
    return rawId
  }
}

function renderEmbedFallback(container: HTMLElement, drawingId: string) {
  container.innerHTML = ''

  const message = document.createElement('div')
  message.className = 'text-muted-foreground text-[12px]'
  message.textContent = `${i18n.t('spaces.drawings.notFound')}: ${drawingId}`
  container.append(message)
}

async function createDrawingSvg(
  drawingId: string,
  isDark: boolean,
): Promise<string | null> {
  const content = await ipc.invoke('spaces:drawings:read', { id: drawingId })

  if (typeof content !== 'string') {
    return null
  }

  const { exportToSvg, restore } = await loadExcalidraw()
  const scene = restore(JSON.parse(content), null, null)
  const svg = await exportToSvg({
    appState: {
      ...scene.appState,
      exportBackground: false,
      exportWithDarkMode: isDark,
    },
    elements: stripUnsafeDrawingElements(scene.elements),
    files: scene.files,
  })

  sanitizeSvgElement(svg)
  svg.style.maxWidth = '100%'
  svg.style.height = 'auto'

  return svg.outerHTML
}

export async function renderDrawingSvg(
  drawingId: string,
  isDark: boolean,
): Promise<string | null> {
  const cacheKey = `${drawingId}|${isDark ? 'dark' : 'light'}`
  const cached = svgCache.get(cacheKey)

  if (cached !== undefined) {
    return cached
  }

  let render = inFlightRenders.get(cacheKey)
  const generation = cacheGeneration

  if (!render || render.generation !== generation) {
    const promise = createDrawingSvg(drawingId, isDark).finally(() => {
      if (inFlightRenders.get(cacheKey)?.promise === promise) {
        inFlightRenders.delete(cacheKey)
      }
    })
    render = { generation, promise }
    inFlightRenders.set(cacheKey, render)
  }

  const markup = await render.promise

  if (cacheGeneration !== generation) {
    return renderDrawingSvg(drawingId, isDark)
  }

  if (markup !== null) {
    svgCache.set(cacheKey, markup)
  }

  return markup
}

export async function renderDrawingEmbed(
  container: HTMLElement,
  drawingId: string,
  isDark: boolean,
) {
  try {
    const markup = await renderDrawingSvg(drawingId, isDark)

    if (markup === null) {
      renderEmbedFallback(container, drawingId)
      return
    }

    container.innerHTML = markup
  }
  catch (error) {
    console.error('[notes] Failed to render drawing embed', error)
    renderEmbedFallback(container, drawingId)
  }
}

export function openDrawingInSpace(drawingId: string) {
  void openDrawingTarget(drawingId)
}
