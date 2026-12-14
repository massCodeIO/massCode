import { Elysia } from 'elysia'
import { describe, expect, it, vi } from 'vitest'
import routes from '../http-import'

const mocks = vi.hoisted(() => ({
  createFolder: vi.fn(() => ({ id: 1 })),
  createRequest: vi.fn(() => ({ id: 10 })),
  updateRequest: vi.fn(() => ({})),
}))

vi.mock('electron-store', () => ({
  default: class {
    get(_k: string, d?: unknown) {
      return d
    }

    set() {}
  },
}))
vi.mock('../../../http/cookies/store', () => ({
  getHttpCookieJar: () => ({ enabled: () => false, setEnabled: vi.fn() }),
}))
vi.mock('../../../storage', () => ({
  useHttpStorage: () => ({
    environments: { createEnvironment: vi.fn() },
    folders: {
      createFolder: mocks.createFolder,
      updateFolder: vi.fn(),
    },
    requests: {
      createRequest: mocks.createRequest,
      getRequestById: vi.fn(),
      updateRequest: mocks.updateRequest,
      updateRuntime: vi.fn(),
    },
  }),
}))

describe('http-import routes with cURL', () => {
  it('previews and applies a cURL command through /http-import/preview and /apply', async () => {
    const app = new Elysia().use(routes)

    const previewRes = await app.handle(
      new Request('http://localhost/http-import/preview', {
        body: JSON.stringify({
          curl: 'curl -X POST https://api.example.com/users -d \'{"ok":true}\'',
        }),
        headers: { 'content-type': 'application/json' },
        method: 'POST',
      }),
    )
    expect(previewRes.status).toBe(200)
    const preview = await previewRes.json()
    expect(preview.collections).toEqual([
      expect.objectContaining({
        name: 'cURL (api.example.com)',
        requests: 1,
        sampleRequests: [
          expect.objectContaining({
            method: 'POST',
            url: 'https://api.example.com/users',
          }),
        ],
      }),
    ])

    const applyRes = await app.handle(
      new Request('http://localhost/http-import/apply', {
        body: JSON.stringify({
          curl: 'curl -X POST https://api.example.com/users -d \'{"ok":true}\'',
        }),
        headers: { 'content-type': 'application/json' },
        method: 'POST',
      }),
    )
    expect(applyRes.status).toBe(200)
    const summary = await applyRes.json()
    expect(summary).toMatchObject({
      collections: 1,
      createdCollectionNames: ['cURL (api.example.com)'],
      requests: 1,
    })
    expect(mocks.createRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        method: 'POST',
        url: 'https://api.example.com/users',
      }),
    )
  })

  it('parses cURL via /http-import/parse-curl and maps errors to 400', async () => {
    const app = new Elysia().use(routes)

    const okRes = await app.handle(
      new Request('http://localhost/http-import/parse-curl', {
        body: JSON.stringify({
          command: 'curl -u user:pass -H "X-Test: 1" https://api.example.com/items?page=2',
        }),
        headers: { 'content-type': 'application/json' },
        method: 'POST',
      }),
    )
    expect(okRes.status).toBe(200)
    const parsed = await okRes.json()
    expect(parsed.requests[0]).toMatchObject({
      auth: { password: 'pass', type: 'basic', username: 'user' },
      headers: [{ key: 'X-Test', value: '1' }],
      method: 'GET',
      query: [{ key: 'page', value: '2' }],
      url: 'https://api.example.com/items',
    })
    expect(parsed.requests[0]).not.toHaveProperty('folderId')
    expect(parsed.requests[0]).not.toHaveProperty('description')

    const badRes = await app.handle(
      new Request('http://localhost/http-import/parse-curl', {
        body: JSON.stringify({ command: 'not a curl command' }),
        headers: { 'content-type': 'application/json' },
        method: 'POST',
      }),
    )
    expect(badRes.status).toBe(400)
    expect(await badRes.json()).toEqual({
      message: 'spaces.http.import.curlErrors.notCurl',
    })

    const emptyPreviewRes = await app.handle(
      new Request('http://localhost/http-import/preview', {
        body: JSON.stringify({}),
        headers: { 'content-type': 'application/json' },
        method: 'POST',
      }),
    )
    expect(emptyPreviewRes.status).toBe(400)
  })
})
