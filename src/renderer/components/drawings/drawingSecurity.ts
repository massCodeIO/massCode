const UNSAFE_DRAWING_ELEMENT_TYPES = new Set(['iframe', 'embeddable'])
const UNSAFE_SVG_TAGS = new Set([
  'script',
  'foreignobject',
  'iframe',
  'object',
  'embed',
  'animate',
  'set',
  'animatetransform',
])
const SAFE_DATA_IMAGE_RE
  = /^data:image\/(?:png|jpe?g|gif|webp|avif);base64,[a-z0-9+/=\s]+$/i
const INTERNAL_FRAGMENT_RE = /^#[\w-]+$/
const UNSAFE_STYLE_RE = /@import|url\([^)]*(?:https?:|data:|javascript:)|javascript:|expression\s*\(/i

export function stripUnsafeDrawingElements<T extends { type?: unknown }>(
  elements: readonly T[],
): T[] {
  return elements.filter(
    element =>
      !element
      || typeof element.type !== 'string'
      || !UNSAFE_DRAWING_ELEMENT_TYPES.has(element.type),
  )
}

function sanitizeSvgNode(element: Element): void {
  const tagName = element.tagName.toLowerCase()

  if (UNSAFE_SVG_TAGS.has(tagName)) {
    element.remove()
    return
  }

  for (const attr of Array.from(element.attributes)) {
    const name = attr.name.toLowerCase()
    const value = attr.value.trim()

    if (name.startsWith('on') || name === 'formaction') {
      element.removeAttribute(attr.name)
      continue
    }

    if (name === 'href' || name === 'xlink:href' || name === 'src') {
      if (tagName === 'a') {
        element.removeAttribute(attr.name)
      }
      else if (tagName === 'image') {
        if (!SAFE_DATA_IMAGE_RE.test(value)) {
          element.removeAttribute(attr.name)
        }
      }
      else if (!INTERNAL_FRAGMENT_RE.test(value)) {
        element.removeAttribute(attr.name)
      }
      continue
    }

    if (name === 'style' && UNSAFE_STYLE_RE.test(value)) {
      element.removeAttribute(attr.name)
    }
  }

  if (tagName === 'style' && element.textContent) {
    if (UNSAFE_STYLE_RE.test(element.textContent)) {
      element.textContent = element.textContent
        .replace(/@import[^;]*;?/gi, '')
        .replace(/url\s*\([^)]*\)/gi, 'none')
        .replace(/javascript\s*:/gi, '')
        .replace(/expression\s*\([^)]*\)/gi, '')
    }
  }

  for (const child of Array.from(element.children)) {
    sanitizeSvgNode(child)
  }
}

export function sanitizeSvgElement(svg: Element): void {
  sanitizeSvgNode(svg)
}
