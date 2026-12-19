import { describe, expect, it } from 'vitest'
import {
  createSafeMindmapTransformer,
  sanitizeMindmapHtml,
  transformSafeMindmap,
} from '../mindmapSecurity'

function collectContent(node: { content?: string, children?: any[] }): string[] {
  const result = [node.content ?? '']
  for (const child of node.children ?? []) {
    result.push(...collectContent(child))
  }
  return result
}

describe('mindmapSecurity', () => {
  it('escapes raw HTML tags in markdown headings and body', () => {
    const transformer = createSafeMindmapTransformer()
    const root = transformSafeMindmap<{ content?: string, children?: any[] }>(
      transformer,
      '# <img src=x onerror=alert(1)>\n\n- <svg onload=alert(1)>x</svg>',
    )
    const combined = collectContent(root).join('\n')

    expect(combined).not.toContain('<img')
    expect(combined).not.toContain('<svg')
    expect(combined).toContain('&lt;img')
    expect(combined).toContain('&lt;svg')
  })

  it('escapes raw HTML inside frontmatter title', () => {
    const transformer = createSafeMindmapTransformer()
    const root = transformSafeMindmap<{ content?: string, children?: any[] }>(
      transformer,
      '---\ntitle: "<img src=x onerror=alert(1)>"\n---\n\n## child 1\n## child 2',
    )

    expect(root.content).not.toContain('<img')
    expect(root.content).toContain('&lt;img')
  })

  it('blocks javascript: links while allowing https: links', () => {
    const transformer = createSafeMindmapTransformer()
    const root = transformSafeMindmap<{ content?: string, children?: any[] }>(
      transformer,
      '# Links\n\n- [bad](javascript:alert(1))\n- [ok](https://example.com)',
    )
    const combined = collectContent(root).join('\n')

    expect(combined).not.toMatch(/href\s*=\s*["']?javascript:/i)
    expect(combined).toContain('href="https://example.com"')
  })

  it('strips dangerous blocks and unsafe attributes directly in sanitizeMindmapHtml', () => {
    const output = sanitizeMindmapHtml(
      '<script>alert(1)</script><a href="javascript:alert(2)" onclick="evil()">hi</a>',
    )

    expect(output).not.toContain('<script')
    expect(output).not.toContain('javascript:')
    expect(output).not.toContain('onclick')
    expect(output).toContain('<a>hi</a>')
  })
})
