import { Buffer } from 'node:buffer'
import { describe, expect, it, vi } from 'vitest'
import { buildCurlPreview } from '../../../../renderer/components/http/requestPreview'
import { looksLikeCurlCommand } from '../../../../shared/httpCurl'
import { parseCurlCommandList, parseCurlFiles, parseCurlText } from '../curl'
import { previewHttpImport } from '../index'
import { importFileLimit } from '../limits'

vi.mock('electron-store', () => ({
  default: class {
    get(_k: string, d?: unknown) {
      return d
    }

    set() {}
  },
}))

describe('looksLikeCurlCommand', () => {
  it('matches single and multiline curl commands with optional prompt or comments', () => {
    expect(looksLikeCurlCommand('curl https://api.example.com')).toBe(true)
    expect(looksLikeCurlCommand('  $ curl -X POST https://api.example.com')).toBe(true)
    expect(looksLikeCurlCommand('## Title\ncurl \\\n  https://api.example.com')).toBe(true)
    expect(looksLikeCurlCommand('curl.exe "https://api.example.com"')).toBe(true)
    expect(looksLikeCurlCommand('curl')).toBe(false)
    expect(looksLikeCurlCommand('https://example.com/curl')).toBe(false)
    expect(looksLikeCurlCommand('fetch("https://api.example.com")')).toBe(false)
  })
})

describe('cURL import parser', () => {
  it('parses Chrome DevTools bash curl with ANSI-C body, headers, cookies, and --compressed', () => {
    const command = `
curl 'https://api.example.com/v1/orders?expand=items&tag=a%20b' \\
  -H 'accept: application/json' \\
  -H 'authorization: Bearer dev-token' \\
  -b 'session=abc123; theme=dark' \\
  --data-raw $'{\\n  "amount": 42,\\n  "note": "it\\'s ok"\\n}' \\
  --compressed
`
    const result = parseCurlText(command)
    expect(result.collections).toHaveLength(1)
    expect(result.collections[0]!.name).toBe('cURL (api.example.com)')
    expect(result.collections[0]!.requests).toEqual([
      expect.objectContaining({
        auth: { type: 'none' },
        body: '{\n  "amount": 42,\n  "note": "it\'s ok"\n}',
        bodyType: 'json',
        headers: [
          { key: 'accept', value: 'application/json' },
          { key: 'authorization', value: 'Bearer dev-token' },
          { key: 'Cookie', value: 'session=abc123; theme=dark' },
        ],
        method: 'POST',
        query: [
          { key: 'expand', value: 'items' },
          { key: 'tag', value: 'a b' },
        ],
        url: 'https://api.example.com/v1/orders',
      }),
    ])
    expect(result.warnings).toEqual([])
  })

  it('parses Windows Chrome DevTools CMD curl escaping', () => {
    const command = [
      'curl ^"https://api.example.com/login^" ^',
      '  -H ^"content-type: application/json^" ^',
      '  --data-raw ^"{^\\^"user^\\^":^\\^"anton^\\^"}^"',
    ].join('\r\n')

    const { requests, warnings } = parseCurlCommandList(command)
    expect(warnings).toEqual([])
    expect(requests[0]).toMatchObject({
      body: '{"user":"anton"}',
      bodyType: 'json',
      headers: [{ key: 'content-type', value: 'application/json' }],
      method: 'POST',
      url: 'https://api.example.com/login',
    })
  })

  it('supports basic auth (-u), resolves Authorization header conflict, and parses --oauth2-bearer', () => {
    const basic = parseCurlCommandList('curl -u "alice:p:a:s:s" https://api.example.com/me')
    expect(basic.requests[0]!.auth).toEqual({
      password: 'p:a:s:s',
      type: 'basic',
      username: 'alice',
    })

    const conflict = parseCurlCommandList(
      'curl -u alice:secret -H "Authorization: Bearer explicit" https://api.example.com/me',
    )
    expect(conflict.requests[0]!.auth).toEqual({ type: 'none' })
    expect(conflict.warnings).toContainEqual(
      expect.objectContaining({
        message: 'Authorization header kept; imported auth helper skipped',
      }),
    )

    const bearer = parseCurlCommandList(
      'curl --oauth2-bearer tok_123 https://api.example.com/me',
    )
    expect(bearer.requests[0]!.auth).toEqual({
      token: 'tok_123',
      type: 'bearer',
    })
  })

  it('handles -G / --get query parameters and --data-urlencode without double encoding', () => {
    const getResult = parseCurlCommandList(
      `curl -G 'https://api.example.com/search?page=1' --data-urlencode 'q=hello world' -d 'sort=asc'`,
    )
    expect(getResult.requests[0]).toMatchObject({
      body: null,
      bodyType: 'none',
      method: 'GET',
      query: [
        { key: 'page', value: '1' },
        { key: 'q', value: 'hello world' },
        { key: 'sort', value: 'asc' },
      ],
      url: 'https://api.example.com/search',
    })

    const postForm = parseCurlCommandList(
      `curl -X POST https://auth.example.com/token --data-urlencode 'grant_type=client_credentials' --data-urlencode 'scope=read write'`,
    )
    expect(postForm.requests[0]).toMatchObject({
      body: null,
      bodyType: 'form-urlencoded',
      formData: [
        { key: 'grant_type', type: 'text', value: 'client_credentials' },
        { key: 'scope', type: 'text', value: 'read write' },
      ],
      method: 'POST',
    })
  })

  it('handles -d / --data / --data-binary and -F / --form / --form-string', () => {
    const formUrlencoded = parseCurlCommandList(
      `curl -H 'Content-Type: application/x-www-form-urlencoded' -d 'a=hello+world' -d 'b=a%26b' https://api.example.com/form`,
    )
    expect(formUrlencoded.requests[0]).toMatchObject({
      body: null,
      bodyType: 'form-urlencoded',
      formData: [
        { key: 'a', type: 'text', value: 'hello world' },
        { key: 'b', type: 'text', value: 'a&b' },
      ],
      method: 'POST',
    })

    const multipart = parseCurlCommandList(
      `curl -F 'file=@"/tmp/my file.txt";type=text/plain' -F 'title=hello' --form-string 'literal=@not-file' https://api.example.com/upload`,
    )
    expect(multipart.requests[0]).toMatchObject({
      body: null,
      bodyType: 'multipart',
      formData: [
        { key: 'file', type: 'file', value: '/tmp/my file.txt' },
        { key: 'title', type: 'text', value: 'hello' },
        { key: 'literal', type: 'text', value: '@not-file' },
      ],
      method: 'POST',
    })
    expect(multipart.warnings).toContainEqual(
      expect.objectContaining({
        message: 'Multipart attributes on field "file" were omitted',
      }),
    )

    const binary = parseCurlCommandList(
      `curl --data-binary @/tmp/payload.bin https://api.example.com/bin`,
    )
    expect(binary.requests[0]).toMatchObject({
      body: '/tmp/payload.bin',
      bodyType: 'binary',
      method: 'POST',
    })
    expect(binary.warnings.length).toBeGreaterThan(0)
  })

  it('supports -I, -X attached, combined short flags, user-agent/referer, and multiple commands', () => {
    const text = `
## Health check
$ curl -sLI https://api.example.com/health

## Create item
curl -XPOST --url=https://other.example.com/items -A 'massCode/1.0' -e 'https://ref.test' -H 'X-Empty;' -d 'plain text'
`
    const result = parseCurlText(text)
    expect(result.collections[0]!.name).toBe('cURL Import')
    expect(result.collections[0]!.requests).toHaveLength(2)
    expect(result.collections[0]!.requests[0]).toMatchObject({
      method: 'HEAD',
      name: 'Health check',
      url: 'https://api.example.com/health',
    })
    expect(result.collections[0]!.requests[1]).toMatchObject({
      body: 'plain text',
      bodyType: 'text',
      headers: [
        { key: 'User-Agent', value: 'massCode/1.0' },
        { key: 'Referer', value: 'https://ref.test' },
        { key: 'X-Empty', value: '' },
      ],
      method: 'POST',
      name: 'Create item',
      url: 'https://other.example.com/items',
    })
  })

  it('roundtrips curl previews generated by buildCurlPreview', () => {
    const jsonPreview = buildCurlPreview(
      {
        auth: { type: 'none' },
        body: '{\n  "name": "Anton"\n}',
        bodyType: 'json',
        description: '',
        folderId: null,
        formData: [],
        headers: [{ key: 'X-Token', value: 'a\'b' }],
        method: 'POST',
        query: [{ key: 'expand', value: 'true' }],
        url: 'https://api.example.com/users',
      },
      { name: 'Create user' },
    )
    const parsedJson = parseCurlCommandList(jsonPreview).requests[0]!
    expect(parsedJson).toMatchObject({
      body: '{\n  "name": "Anton"\n}',
      bodyType: 'json',
      headers: [
        { key: 'X-Token', value: 'a\'b' },
        { key: 'Content-Type', value: 'application/json' },
      ],
      method: 'POST',
      name: 'Create user',
      query: [{ key: 'expand', value: 'true' }],
      url: 'https://api.example.com/users',
    })

    const multipartPreview = buildCurlPreview({
      auth: { type: 'none' },
      body: null,
      bodyType: 'multipart',
      description: '',
      folderId: null,
      formData: [
        { key: 'title', type: 'text', value: 'Anton' },
        { key: 'file', type: 'file', value: '/tmp/demo.txt' },
      ],
      headers: [],
      method: 'POST',
      query: [],
      url: 'https://api.example.com/upload',
    })
    const parsedMultipart = parseCurlCommandList(multipartPreview).requests[0]!
    expect(parsedMultipart).toMatchObject({
      bodyType: 'multipart',
      formData: [
        { key: 'title', type: 'text', value: 'Anton' },
        { key: 'file', type: 'file', value: '/tmp/demo.txt' },
      ],
    })
  })

  it('integrates into previewHttpImport and supports .curl files', async () => {
    const preview = await previewHttpImport({
      curl: `curl -X DELETE 'https://api.example.com/items/12?force=true'`,
    })
    expect(preview.collections).toEqual([
      {
        folders: 0,
        index: 0,
        name: 'cURL (api.example.com)',
        requests: 1,
        runtime: [],
        sampleRequests: [
          {
            method: 'DELETE',
            name: 'DELETE api.example.com items-12',
            url: 'https://api.example.com/items/12',
          },
        ],
      },
    ])

    const fromFiles = parseCurlFiles([
      { content: 'curl https://api.example.com/ping', name: 'ping.curl' },
      { content: '{"openapi":"3.0.0"}', name: 'spec.json' },
    ])
    expect(fromFiles.collections).toHaveLength(1)
    expect(fromFiles.warnings).toEqual([])
  })

  it('rejects empty, non-curl, unterminated quotes, missing URL, and oversized input', () => {
    expect(() => parseCurlCommandList('   ')).toThrow(
      'spaces.http.import.curlErrors.empty',
    )
    expect(() => parseCurlCommandList('wget https://example.com')).toThrow(
      'spaces.http.import.curlErrors.notCurl',
    )
    expect(() => parseCurlCommandList('curl "https://example.com')).toThrow(
      'spaces.http.import.curlErrors.unterminatedQuote',
    )
    expect(() => parseCurlCommandList('curl -X POST -H "A: B"')).toThrow(
      'spaces.http.import.curlErrors.missingUrl',
    )

    const oversized = `curl https://example.com -d '${'a'.repeat(importFileLimit + 10)}'`
    expect(Buffer.byteLength(oversized)).toBeGreaterThan(importFileLimit)
    expect(() => parseCurlCommandList(oversized)).toThrow(
      'spaces.http.import.runtimeWarnings.fileLimit',
    )
  })
})
