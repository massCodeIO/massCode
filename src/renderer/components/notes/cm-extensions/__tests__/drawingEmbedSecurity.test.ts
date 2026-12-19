import {
  sanitizeSvgElement,
  stripUnsafeDrawingElements,
} from '@/components/drawings/drawingSecurity'
import { describe, expect, it } from 'vitest'

class FakeElement {
  tagName: string
  attributes: Array<{ name: string, value: string }>
  children: FakeElement[]
  parent: FakeElement | null = null
  textContent: string

  constructor(
    tagName: string,
    attrs: Record<string, string> = {},
    children: FakeElement[] = [],
    textContent = '',
  ) {
    this.tagName = tagName
    this.attributes = Object.entries(attrs).map(([name, value]) => ({
      name,
      value,
    }))
    this.children = children
    this.textContent = textContent
    for (const child of children) {
      child.parent = this
    }
  }

  getAttribute(name: string) {
    return this.attributes.find(attr => attr.name === name)?.value ?? null
  }

  removeAttribute(name: string) {
    this.attributes = this.attributes.filter(attr => attr.name !== name)
  }

  remove() {
    if (!this.parent) {
      return
    }
    this.parent.children = this.parent.children.filter(child => child !== this)
    this.parent = null
  }
}

describe('drawingSecurity', () => {
  it('filters iframe and embeddable elements out of drawing scenes', () => {
    const filtered = stripUnsafeDrawingElements([
      { type: 'rectangle', id: '1' },
      { type: 'iframe', id: '2' },
      { type: 'embeddable', id: '3' },
      { type: 'text', id: '4' },
    ])

    expect(filtered.map(item => item.id)).toEqual(['1', '4'])
  })

  it('strips active SVG elements, handlers, anchor links, and remote images while preserving safe data images and fragments', () => {
    const script = new FakeElement('script', {}, [], 'alert(1)')
    const foreignObject = new FakeElement('foreignObject')
    const anchor = new FakeElement('a', {
      href: 'https://example.com',
      onclick: 'alert(1)',
    })
    const remoteImage = new FakeElement('image', {
      href: 'https://tracker.example/pixel.png',
    })
    const safeImage = new FakeElement('image', {
      href: 'data:image/png;base64,iVBORw0KGgo=',
    })
    const safeUse = new FakeElement('use', {
      'xlink:href': '#clip-1',
    })
    const badStyle = new FakeElement(
      'style',
      {},
      [],
      '@import url(https://evil.test/x.css); .a { fill: red; }',
    )
    const svg = new FakeElement(
      'svg',
      { onload: 'alert(1)', style: 'background: url(https://evil.test/bg)' },
      [script, foreignObject, anchor, remoteImage, safeImage, safeUse, badStyle],
    )

    sanitizeSvgElement(svg as unknown as Element)

    expect(svg.getAttribute('onload')).toBeNull()
    expect(svg.getAttribute('style')).toBeNull()
    expect(svg.children.map(child => child.tagName)).toEqual([
      'a',
      'image',
      'image',
      'use',
      'style',
    ])
    expect(anchor.getAttribute('href')).toBeNull()
    expect(anchor.getAttribute('onclick')).toBeNull()
    expect(remoteImage.getAttribute('href')).toBeNull()
    expect(safeImage.getAttribute('href')).toBe('data:image/png;base64,iVBORw0KGgo=')
    expect(safeUse.getAttribute('xlink:href')).toBe('#clip-1')
    expect(badStyle.textContent).not.toContain('@import')
    expect(badStyle.textContent).not.toContain('https://evil.test')
    expect(badStyle.textContent).toContain('.a { fill: red; }')
  })
})
