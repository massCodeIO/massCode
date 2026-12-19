import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDragGhostElement } from '../dragGhost'

interface FakeElement {
  tagName: string
  id: string
  className: string
  textContent: string
  children: FakeElement[]
  appendChild: (child: FakeElement) => FakeElement
  innerHTML: string
}

function createFakeElement(tagName: string): FakeElement {
  const children: FakeElement[] = []
  const el: Omit<FakeElement, 'innerHTML'> = {
    tagName,
    id: '',
    className: '',
    textContent: '',
    children,
    appendChild(child: FakeElement) {
      children.push(child)
      return child
    },
  }

  Object.defineProperty(el, 'innerHTML', {
    get() {
      throw new Error('innerHTML must not be accessed')
    },
    set() {
      throw new Error('innerHTML must not be assigned')
    },
  })

  return el as FakeElement
}

describe('createDragGhostElement', () => {
  beforeEach(() => {
    vi.stubGlobal('document', {
      createElement: vi.fn((tagName: string) => createFakeElement(tagName)),
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('renders single-item label as plain text without touching innerHTML', () => {
    const payload = '<img src=x onerror=alert(1)>'
    const el = createDragGhostElement(payload, 1) as unknown as FakeElement

    expect(el.tagName).toBe('div')
    expect(el.id).toBe('ghost')
    expect(el.className).toBe(
      'fixed left-[-100%] text-foreground truncate max-w-[200px]',
    )
    expect(el.textContent).toBe(payload)
    expect(el.children).toHaveLength(0)
  })

  it('renders multi-item count inside a span badge without touching innerHTML', () => {
    const el = createDragGhostElement(
      '<img src=x onerror=alert(1)>',
      3,
    ) as unknown as FakeElement

    expect(el.tagName).toBe('div')
    expect(el.id).toBe('ghost')
    expect(el.className).toBe(
      'fixed left-[-100%] text-foreground truncate max-w-[200px] flex items-center',
    )
    expect(el.children).toHaveLength(1)
    expect(el.children[0].tagName).toBe('span')
    expect(el.children[0].className).toBe(
      'rounded-full bg-primary text-white px-2 py-0.5 text-xs ml-3',
    )
    expect(el.children[0].textContent).toBe('3')
  })
})
