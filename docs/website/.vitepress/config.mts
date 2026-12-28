import { defineConfig, type HeadConfig } from 'vitepress'
import { version } from './_data/assets.json'

const siteUrl = 'https://masscode.io'
const siteTitle = 'massCode'
const redditUrl = 'https://www.reddit.com/r/massCode/'
const description = 'Free, open-source, local-first Markdown developer workspace for snippets, notes, HTTP requests, drawings, math, dev tools, AI, and local MCP.'
const ogImage = `${siteUrl}/og-image.png`
const gsv = 'h-rU1tSutO83wOyvi4syrk_XTvgennlUPkL6fMmq5cI'

function resolvePagePath(relativePath: string) {
  if (!relativePath || relativePath === 'index.md')
    return '/'

  if (relativePath.endsWith('/index.md'))
    return `/${relativePath.slice(0, -'index.md'.length)}`

  return `/${relativePath.replace(/\.md$/, '.html')}`
}

function resolvePageUrl(relativePath: string) {
  return new URL(resolvePagePath(relativePath), siteUrl).toString()
}

function buildSeoHead({
  relativePath,
  pageTitle,
  pageDescription,
  ogType = 'website',
  isNotFound,
}: {
  relativePath: string
  pageTitle: string
  pageDescription: string
  ogType?: 'website' | 'article'
  isNotFound?: boolean
}): HeadConfig[] {
  if (isNotFound)
    return [['meta', { name: 'robots', content: 'noindex, nofollow' }]]

  const pageUrl = resolvePageUrl(relativePath)

  return [
    ['link', { rel: 'canonical', href: pageUrl }],
    ['meta', { property: 'og:type', content: ogType }],
    ['meta', { property: 'og:site_name', content: siteTitle }],
    ['meta', { property: 'og:title', content: pageTitle }],
    ['meta', { property: 'og:description', content: pageDescription }],
    ['meta', { property: 'og:url', content: pageUrl }],
    ['meta', { property: 'og:image', content: ogImage }],
    ['meta', { property: 'og:image:width', content: '1200' }],
    ['meta', { property: 'og:image:height', content: '630' }],
    ['meta', { property: 'og:image:alt', content: 'massCode developer workspace with Notes, Code with the AI assistant, and Drawings' }],
    ['meta', { name: 'twitter:card', content: 'summary_large_image' }],
    ['meta', { name: 'twitter:title', content: pageTitle }],
    ['meta', { name: 'twitter:description', content: pageDescription }],
    ['meta', { name: 'twitter:image', content: ogImage }],
    ['meta', { name: 'twitter:image:alt', content: 'massCode developer workspace with Notes, Code with the AI assistant, and Drawings' }],
  ]
}

export default defineConfig({
  title: siteTitle,
  description,

  sitemap: {
    hostname: siteUrl,
    transformItems(items) {
      return items.filter(item => !item.url.endsWith('/404.html'))
    },
  },

  head: [
    ['link', { rel: 'icon', type: 'image/png', href: '/logo-64w.png' }],
    ['meta', { name: 'google-site-verification', content: gsv }],
  ],

  transformPageData(pageData) {
    const pageTitle = pageData.title || siteTitle
    const titleTemplate = pageData.titleTemplate ?? siteTitle
    const socialTitle = titleTemplate === false || pageTitle === titleTemplate
      ? pageTitle
      : `${pageTitle} | ${titleTemplate === true ? siteTitle : titleTemplate}`
    const isBlogArticle = pageData.relativePath.startsWith('blog/')
      && pageData.relativePath !== 'blog/index.md'
      && !pageData.isNotFound
    const head = buildSeoHead({
      relativePath: pageData.relativePath,
      pageTitle: socialTitle,
      pageDescription: pageData.description || description,
      ogType: isBlogArticle ? 'article' : 'website',
      isNotFound: pageData.isNotFound,
    })

    if (pageData.relativePath === 'index.md') {
      head.push(['script', { type: 'application/ld+json' }, JSON.stringify({
        '@context': 'https://schema.org',
        '@type': 'SoftwareApplication',
        'name': siteTitle,
        'url': `${siteUrl}/`,
        'description': pageData.description || description,
        'applicationCategory': 'DeveloperApplication',
        'operatingSystem': 'macOS, Windows, Linux, iOS, iPadOS',
        'isAccessibleForFree': true,
        'license': 'https://www.gnu.org/licenses/agpl-3.0.html',
        'downloadUrl': `${siteUrl}/download/`,
        'offers': { '@type': 'Offer', 'price': 0, 'priceCurrency': 'USD' },
      })])
    }

    if (pageData.relativePath === 'documentation/ios.md' && !pageData.isNotFound) {
      head.push(['script', { type: 'application/ld+json' }, JSON.stringify({
        '@context': 'https://schema.org',
        '@type': 'MobileApplication',
        'name': 'massCode for iOS & iPadOS',
        'url': resolvePageUrl(pageData.relativePath),
        'description': pageData.description || description,
        'applicationCategory': 'DeveloperApplication',
        'operatingSystem': 'iOS, iPadOS',
        'isAccessibleForFree': true,
        'downloadUrl': 'https://apps.apple.com/app/id6850101128',
        'installUrl': 'https://apps.apple.com/app/id6850101128',
        'offers': { '@type': 'Offer', 'price': 0, 'priceCurrency': 'USD' },
      })])
    }

    if (pageData.relativePath.startsWith('blog/') && !pageData.isNotFound) {
      const breadcrumbs = [
        { name: 'Home', item: `${siteUrl}/` },
        { name: 'Blog', item: `${siteUrl}/blog/` },
      ]

      if (isBlogArticle) {
        breadcrumbs.push({
          name: pageData.title,
          item: resolvePageUrl(pageData.relativePath),
        })

        const publishedDate = pageData.frontmatter.date ? String(pageData.frontmatter.date) : undefined
        const modifiedDate = pageData.frontmatter.updated ? String(pageData.frontmatter.updated) : publishedDate
        if (publishedDate)
          head.push(['meta', { property: 'article:published_time', content: publishedDate }])
        if (modifiedDate && modifiedDate !== publishedDate)
          head.push(['meta', { property: 'article:modified_time', content: modifiedDate }])

        head.push(['script', { type: 'application/ld+json' }, JSON.stringify({
          '@context': 'https://schema.org',
          '@type': 'BlogPosting',
          'headline': pageData.title,
          'description': pageData.description || description,
          'url': resolvePageUrl(pageData.relativePath),
          'image': ogImage,
          ...(publishedDate ? { datePublished: publishedDate } : {}),
          ...(modifiedDate ? { dateModified: modifiedDate } : {}),
          'author': {
            '@type': 'Person',
            'name': 'Anton Reshetov',
            'url': 'https://antonreshetov.com/',
          },
          'publisher': {
            '@type': 'Organization',
            'name': siteTitle,
            'url': `${siteUrl}/`,
          },
          'mainEntityOfPage': {
            '@type': 'WebPage',
            '@id': resolvePageUrl(pageData.relativePath),
          },
        })])
      }

      head.push(['script', { type: 'application/ld+json' }, JSON.stringify({
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        'itemListElement': breadcrumbs.map((breadcrumb, index) => ({
          '@type': 'ListItem',
          'position': index + 1,
          ...breadcrumb,
        })),
      })])
    }

    if (pageData.relativePath.startsWith('compare/') && !pageData.isNotFound) {
      const breadcrumbs = [
        { name: 'Home', item: `${siteUrl}/` },
        { name: 'Compare', item: `${siteUrl}/compare/` },
      ]

      if (pageData.relativePath !== 'compare/index.md') {
        breadcrumbs.push({
          name: pageData.title,
          item: resolvePageUrl(pageData.relativePath),
        })
      }

      head.push(['script', { type: 'application/ld+json' }, JSON.stringify({
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        'itemListElement': breadcrumbs.map((breadcrumb, index) => ({
          '@type': 'ListItem',
          'position': index + 1,
          ...breadcrumb,
        })),
      })])
    }

    // Page head is included in both rendered HTML and client-side navigation.
    pageData.frontmatter.head = [...(pageData.frontmatter.head || []), ...head]
  },

  transformHead({ pageData }) {
    if (pageData.isNotFound)
      return [['meta', { name: 'robots', content: 'noindex, nofollow' }]]
  },

  themeConfig: {
    logo: '/logo-64w.png',

    nav: [
      { text: 'Documentation', link: '/documentation/' },
      { text: 'Compare', link: '/compare/' },
      { text: 'Blog', link: '/blog/' },
      {
        text: 'Community',
        items: [
          { text: 'GitHub Discussions', link: 'https://github.com/massCodeIO/massCode/discussions' },
          { text: 'Reddit r/massCode', link: redditUrl },
          { text: 'Report a bug', link: 'https://github.com/massCodeIO/massCode/issues/new/choose' },
        ],
      },
      { text: 'Sponsorship', link: '/sponsor/' },
      { text: 'Donate', link: '/donate/' },
      {
        text: version,
        items: [
          { text: 'Download', link: '/download/' },
          { text: 'Change Log', link: 'https://github.com/massCodeIO/massCode/releases' },
        ],
      },
    ],

    sidebar: {
      '/blog/': [
        {
          text: 'Blog',
          items: [
            { text: 'Overview', link: '/blog/' },
            { text: 'From Snippet Manager to Workspace', link: '/blog/from-snippet-manager-to-local-first-workspace' },
            { text: 'How to Organize Code Snippets', link: '/blog/how-to-organize-code-snippets' },
          ],
        },
      ],
      '/compare/': [
        {
          text: 'Compare',
          items: [
            { text: 'Overview', link: '/compare/' },
            { text: 'massCode vs Pieces', link: '/compare/pieces' },
            { text: 'massCode vs Cacher', link: '/compare/cacher' },
            { text: 'massCode vs SnippetsLab', link: '/compare/snippetslab' },
            { text: 'massCode vs Raycast Snippets', link: '/compare/raycast' },
            { text: 'massCode vs GitHub Gist', link: '/compare/github-gist' },
            { text: 'massCode vs Obsidian', link: '/compare/obsidian' },
            { text: 'massCode vs AFFiNE', link: '/compare/affine' },
            { text: 'massCode vs Postman', link: '/compare/postman' },
            { text: 'massCode vs Bruno', link: '/compare/bruno' },
            { text: 'massCode vs Yaak', link: '/compare/yaak' },
            { text: 'massCode vs Todoist', link: '/compare/todoist' },
            { text: 'massCode vs TickTick', link: '/compare/ticktick' },
            { text: 'massCode vs Things 3', link: '/compare/things' },
            { text: 'massCode vs Apple Reminders', link: '/compare/apple-reminders' },
            { text: 'massCode vs Obsidian Tasks', link: '/compare/obsidian-tasks' },
            { text: 'massCode vs DevToys', link: '/compare/devtoys' },
            { text: 'massCode vs Soulver', link: '/compare/soulver' },
            { text: 'Best Code Snippet Managers', link: '/compare/best-code-snippet-managers' },
            { text: 'Code Snippet Manager for Mac', link: '/compare/code-snippet-manager-for-mac' },
            { text: 'Code Snippet Manager for Windows', link: '/compare/code-snippet-manager-for-windows' },
            { text: 'Best Open-Source Snippet Manager', link: '/compare/best-open-source' },
            { text: 'Local-First Alternative to Pieces / Cacher', link: '/compare/local-first' },
            { text: 'Markdown-First Task Manager', link: '/compare/markdown-first-tasks' },
          ],
        },
      ],
      '/documentation/': [
        {
          text: 'General',
          items: [
            { text: 'Overview', link: '/documentation/' },
            { text: 'Command Palette', link: '/documentation/command-palette' },
            { text: 'Global Picker', link: '/documentation/global-picker' },
            { text: 'Search', link: '/documentation/search' },
            { text: 'Storage', link: '/documentation/storage' },
            { text: 'Sync', link: '/documentation/sync' },
            { text: 'iOS & iPadOS', link: '/documentation/ios' },
            { text: 'Imports', link: '/documentation/imports' },
            { text: 'Clipper', link: '/documentation/clipper' },
            { text: 'Appearance', link: '/documentation/themes' },
          ],
        },
        {
          text: 'AI & MCP',
          items: [
            { text: 'AI Assistant', link: '/documentation/ai' },
            { text: 'MCP Quickstart', link: '/documentation/mcp/' },
            { text: 'MCP Workflows', link: '/documentation/mcp/workflows' },
            { text: 'MCP Reference', link: '/documentation/mcp/reference' },
          ],
        },
        {
          text: 'Code',
          items: [
            { text: 'Overview', link: '/documentation/code/' },
            { text: 'Snippets', link: '/documentation/code/snippets' },
            { text: 'Fragments', link: '/documentation/code/fragments' },
            { text: 'Description', link: '/documentation/code/description' },
            { text: 'Library', link: '/documentation/code/library' },
            { text: 'Folders', link: '/documentation/code/folders' },
            { text: 'Tags', link: '/documentation/code/tags' },
          ],
        },
        {
          text: 'Notes',
          items: [
            { text: 'Overview', link: '/documentation/notes/' },
            { text: 'Dashboard', link: '/documentation/notes/dashboard' },
            { text: 'Library', link: '/documentation/notes/library' },
            { text: 'Tasks', link: '/documentation/notes/tasks' },
            { text: 'Folders', link: '/documentation/notes/folders' },
            { text: 'Tags', link: '/documentation/notes/tags' },
            { text: 'Internal Links', link: '/documentation/notes/internal-links' },
            { text: 'Note Inspector', link: '/documentation/notes/inspector' },
            { text: 'Images', link: '/documentation/notes/images' },
            { text: 'Callouts', link: '/documentation/notes/callouts' },
            { text: 'Mermaid', link: '/documentation/notes/mermaid' },
            { text: 'Mindmap', link: '/documentation/notes/mindmap' },
            { text: 'Presentation', link: '/documentation/notes/presentation' },
          ],
        },
        {
          text: 'HTTP',
          items: [
            { text: 'Overview', link: '/documentation/http/' },
            { text: 'Collections & Folders', link: '/documentation/http/collections' },
            { text: 'Requests', link: '/documentation/http/requests' },
            { text: 'Authorization', link: '/documentation/http/authorization' },
            { text: 'Environments', link: '/documentation/http/environments' },
            { text: 'Responses & History', link: '/documentation/http/responses' },
            { text: 'Tests & Variables', link: '/documentation/http/tests' },
            { text: 'JavaScript Scripts', link: '/documentation/http/scripts' },
            { text: 'Folder Runner', link: '/documentation/http/runner' },
            { text: 'CLI Runner', link: '/documentation/http/cli' },
            { text: 'GraphQL', link: '/documentation/http/graphql' },
            { text: 'WebSocket', link: '/documentation/http/websocket' },
            { text: 'Settings', link: '/documentation/http/settings' },
            { text: 'Debugging', link: '/documentation/http/debugging' },
            { text: 'Importing Collections', link: '/documentation/http/importing' },
          ],
        },
        {
          text: 'Math',
          items: [
            { text: 'Overview', link: '/documentation/math/' },
          ],
        },
        {
          text: 'Drawings',
          items: [
            { text: 'Overview', link: '/documentation/drawings/' },
          ],
        },
        {
          text: 'Tools',
          items: [
            { text: 'Overview', link: '/documentation/tools/' },
            { text: 'JSON Diff', link: '/documentation/tools/json-diff' },
          ],
        },
      ],
    },

    socialLinks: [
      { icon: 'github', link: 'https://github.com/massCodeIO/massCode' },
      { icon: 'reddit', link: redditUrl, ariaLabel: 'massCode on Reddit' },
    ],

    footer: {
      message: 'massCode · <a href="https://github.com/massCodeIO/massCode/blob/main/LICENSE">AGPL v3</a> · <a href="/privacy/">Privacy</a>',
      copyright: '© 2019–present <a href="https://antonreshetov.com/">Anton Reshetov</a>',
    },

    editLink: {
      pattern: 'https://github.com/massCodeIO/massCode/edit/main/docs/website/:path',
      text: 'Edit this page on GitHub',
    },

    carbonAds: {
      code: 'CE7DEKQM',
      placement: 'masscodeio',
    },

    algolia: {
      appId: '92Q94XIWQY',
      apiKey: '2d71b8791faff1435f75479ffbea2f2e',
      indexName: 'masscode',
    },
  },
})
