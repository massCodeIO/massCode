import { Transformer } from 'markmap-lib'

interface MindmapNodeLike {
  content?: unknown
  children?: unknown
}

interface MindmapTransformResult {
  root?: unknown
  frontmatter?: Record<string, unknown>
}

interface MindmapTransformerLike {
  md?: {
    set?: (options: { html: boolean }) => unknown
    validateLink?: (url: string) => boolean
  }
  transform: (content: string) => MindmapTransformResult
}

const ALLOWED_TAGS = new Set([
  'a',
  'b',
  'br',
  'code',
  'del',
  'em',
  'i',
  'ins',
  'kbd',
  'mark',
  'pre',
  's',
  'span',
  'strong',
  'sub',
  'sup',
  'u',
])

const DROP_WITH_CHILDREN_TAGS = new Set([
  'embed',
  'foreignobject',
  'form',
  'iframe',
  'math',
  'object',
  'script',
  'style',
  'svg',
])

const SAFE_URL_RE = /^https?:\/\//i

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll('\'', '&#39;')
}

function sanitizeElement(node: Element, doc: Document): Node[] {
  const tag = node.tagName.toLowerCase()

  if (DROP_WITH_CHILDREN_TAGS.has(tag)) {
    return []
  }

  const sanitizedChildren: Node[] = []
  for (const child of Array.from(node.childNodes)) {
    sanitizedChildren.push(...sanitizeNode(child, doc))
  }

  if (!ALLOWED_TAGS.has(tag)) {
    return sanitizedChildren
  }

  const clean = doc.createElement(tag)

  if (tag === 'a') {
    const href = node.getAttribute('href')
    if (href && SAFE_URL_RE.test(href.trim())) {
      clean.setAttribute('href', href.trim())
    }
    const title = node.getAttribute('title')
    if (title) {
      clean.setAttribute('title', title)
    }
  }
  else if (tag === 'code' || tag === 'span') {
    const className = node.getAttribute('class')
    if (className) {
      clean.setAttribute('class', className)
    }
  }

  for (const child of sanitizedChildren) {
    clean.appendChild(child)
  }

  return [clean]
}

function sanitizeNode(node: Node, doc: Document): Node[] {
  if (node.nodeType === 3) {
    return [doc.createTextNode(node.nodeValue ?? '')]
  }

  if (node.nodeType === 1) {
    return sanitizeElement(node as Element, doc)
  }

  return []
}

function sanitizeMindmapHtmlFallback(html: string): string {
  // Pure-Node fallback (unit tests without DOMParser): preserve safe text
  // escaping while keeping only harmless allowlisted inline tags.
  const withoutDangerousBlocks = html.replace(
    /<\s*(script|style|svg|math|iframe|object|embed|form|foreignobject)\b[\s\S]*?(?:<\s*\/\s*\1\s*>|$)/gi,
    '',
  )

  return withoutDangerousBlocks.replace(
    /<(\/?)([a-z][a-z0-9-]*)\b([^>]*)>/gi,
    (match, slash: string, rawTag: string, rawAttrs: string) => {
      const tag = rawTag.toLowerCase()
      if (!ALLOWED_TAGS.has(tag)) {
        return escapeHtml(match)
      }

      if (slash) {
        return `</${tag}>`
      }

      if (tag === 'br') {
        return '<br>'
      }

      if (tag === 'a') {
        const hrefMatch = rawAttrs.match(
          /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/i,
        )
        const href = (hrefMatch?.[1] ?? hrefMatch?.[2] ?? hrefMatch?.[3] ?? '')
          .trim()
        const titleMatch = rawAttrs.match(
          /\btitle\s*=\s*(?:"([^"]*)"|'([^']*)')/i,
        )
        const title = titleMatch?.[1] ?? titleMatch?.[2]
        const attrs: string[] = []
        if (href && SAFE_URL_RE.test(href)) {
          attrs.push(`href="${escapeHtml(href)}"`)
        }
        if (title) {
          attrs.push(`title="${escapeHtml(title)}"`)
        }
        return attrs.length > 0 ? `<a ${attrs.join(' ')}>` : '<a>'
      }

      if (tag === 'code' || tag === 'span') {
        const classMatch = rawAttrs.match(
          /\bclass\s*=\s*(?:"([^"]*)"|'([^']*)')/i,
        )
        const className = classMatch?.[1] ?? classMatch?.[2]
        return className ? `<${tag} class="${escapeHtml(className)}">` : `<${tag}>`
      }

      return `<${tag}>`
    },
  )
}

export function sanitizeMindmapHtml(html: string): string {
  if (!html) {
    return ''
  }

  if (typeof DOMParser !== 'undefined') {
    const parser = new DOMParser()
    const doc = parser.parseFromString(html, 'text/html')
    const out = doc.implementation.createHTMLDocument('')
    const wrapper = out.createElement('div')
    for (const child of Array.from(doc.body.childNodes)) {
      for (const safeChild of sanitizeNode(child, out)) {
        wrapper.appendChild(safeChild)
      }
    }
    return wrapper.innerHTML
  }

  return sanitizeMindmapHtmlFallback(html)
}

function sanitizeMindmapNode(node: MindmapNodeLike): void {
  if (typeof node.content === 'string') {
    node.content = sanitizeMindmapHtml(node.content)
  }

  if (Array.isArray(node.children)) {
    for (const child of node.children) {
      if (child && typeof child === 'object') {
        sanitizeMindmapNode(child as MindmapNodeLike)
      }
    }
  }
}

export function createSafeMindmapTransformer(): Transformer {
  const transformer = new Transformer()
  const md = (transformer as unknown as MindmapTransformerLike).md
  md?.set?.({ html: false })
  if (md) {
    md.validateLink = (url: string) => SAFE_URL_RE.test(url.trim())
  }
  return transformer
}

export function transformSafeMindmap<T>(
  transformer: MindmapTransformerLike,
  content: string,
): T {
  const result = transformer.transform(content)
  const root = result.root

  if (!root || typeof root !== 'object') {
    return root as T
  }

  const rootNode = root as MindmapNodeLike
  if (
    result.frontmatter
    && typeof result.frontmatter.title === 'string'
    && rootNode.content === result.frontmatter.title
  ) {
    rootNode.content = escapeHtml(result.frontmatter.title)
  }

  sanitizeMindmapNode(rootNode)
  return root as T
}
