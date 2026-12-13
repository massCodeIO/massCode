import { Elysia } from 'elysia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import httpEnvironments from '../http-environments'
import httpRequests from '../http-requests'
import noteTags from '../note-tags'
import notes from '../notes'
import snippets from '../snippets'
import tags from '../tags'

const context = vi.hoisted(() => ({
  snippets: {
    addTagToSnippet: vi.fn(),
    createSnippet: vi.fn(),
    deleteSnippet: vi.fn(),
    deleteSnippetContent: vi.fn(),
    deleteTagFromSnippet: vi.fn(),
    emptyTrash: vi.fn(),
    updateSnippetContent: vi.fn(),
  },
  snippetTags: {
    createTag: vi.fn(),
    deleteTag: vi.fn(),
  },
  notes: {
    addTagToNote: vi.fn(),
    createNote: vi.fn(),
    deleteNote: vi.fn(),
    deleteTagFromNote: vi.fn(),
    emptyTrash: vi.fn(),
  },
  noteTags: {
    createTag: vi.fn(),
    deleteTag: vi.fn(),
    updateTag: vi.fn(),
  },
  httpRequests: {
    deleteRequest: vi.fn(),
    emptyTrash: vi.fn(),
  },
  httpEnvironments: {
    deleteEnvironment: vi.fn(),
    setActiveEnvironment: vi.fn(),
  },
  runTasksCleanupNow: vi.fn(),
}))

vi.mock('../../../storage', () => ({
  useStorage: () => ({
    snippets: context.snippets,
    tags: context.snippetTags,
  }),
  useNotesStorage: () => ({
    notes: context.notes,
    tags: context.noteTags,
  }),
  useHttpStorage: () => ({
    environments: context.httpEnvironments,
    requests: context.httpRequests,
  }),
}))

vi.mock('../../../tasks', () => ({
  runTasksCleanupNow: context.runTasksCleanupNow,
}))

vi.mock('../../../http/secrets', () => ({
  deleteEnvironmentSecrets: vi.fn(),
  getUsableSecretKeys: vi.fn(() => []),
}))

function createBusyError() {
  return Object.assign(new Error('resource busy or locked'), { code: 'EBUSY' })
}

function createCloudPendingError() {
  return new Error('CLOUD_FILE_NOT_DOWNLOADED: pending download')
}

function createHydratingError() {
  return new Error('VAULT_HYDRATING: hydrating')
}

function send(app: Elysia<any>, path: string, method: string, body?: unknown) {
  return app.handle(
    new Request(`http://localhost${path}`, {
      method,
      ...(body !== undefined
        ? {
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(body),
          }
        : {}),
    }),
  )
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('storage error mapping across mutating routes', () => {
  it.each([
    [
      'POST /snippets',
      snippets,
      '/snippets',
      'POST',
      { name: 'test' },
      () => context.snippets.createSnippet,
    ],
    [
      'PATCH /snippets/:id/contents/:contentId',
      snippets,
      '/snippets/1/contents/10',
      'PATCH',
      { value: 'updated' },
      () => context.snippets.updateSnippetContent,
    ],
    [
      'POST /snippets/:id/tags/:tagId',
      snippets,
      '/snippets/1/tags/2',
      'POST',
      undefined,
      () => context.snippets.addTagToSnippet,
    ],
    [
      'DELETE /snippets/:id/tags/:tagId',
      snippets,
      '/snippets/1/tags/2',
      'DELETE',
      undefined,
      () => context.snippets.deleteTagFromSnippet,
    ],
    [
      'DELETE /snippets/:id',
      snippets,
      '/snippets/1',
      'DELETE',
      undefined,
      () => context.snippets.deleteSnippet,
    ],
    [
      'DELETE /snippets/trash',
      snippets,
      '/snippets/trash',
      'DELETE',
      undefined,
      () => context.snippets.emptyTrash,
    ],
    [
      'DELETE /snippets/:id/contents/:contentId',
      snippets,
      '/snippets/1/contents/10',
      'DELETE',
      undefined,
      () => context.snippets.deleteSnippetContent,
    ],
    [
      'POST /notes',
      notes,
      '/notes',
      'POST',
      { name: 'test' },
      () => context.notes.createNote,
    ],
    [
      'POST /notes/:id/tags/:tagId',
      notes,
      '/notes/1/tags/2',
      'POST',
      undefined,
      () => context.notes.addTagToNote,
    ],
    [
      'DELETE /notes/:id/tags/:tagId',
      notes,
      '/notes/1/tags/2',
      'DELETE',
      undefined,
      () => context.notes.deleteTagFromNote,
    ],
    [
      'DELETE /notes/:id',
      notes,
      '/notes/1',
      'DELETE',
      undefined,
      () => context.notes.deleteNote,
    ],
    [
      'DELETE /notes/trash',
      notes,
      '/notes/trash',
      'DELETE',
      undefined,
      () => context.notes.emptyTrash,
    ],
    [
      'POST /notes/tasks/cleanup',
      notes,
      '/notes/tasks/cleanup',
      'POST',
      undefined,
      () => context.runTasksCleanupNow,
    ],
    [
      'DELETE /http-requests/:id',
      httpRequests,
      '/http-requests/1',
      'DELETE',
      undefined,
      () => context.httpRequests.deleteRequest,
    ],
    [
      'DELETE /http-requests/trash',
      httpRequests,
      '/http-requests/trash',
      'DELETE',
      undefined,
      () => context.httpRequests.emptyTrash,
    ],
    [
      'DELETE /http-environments/:id',
      httpEnvironments,
      '/http-environments/1',
      'DELETE',
      undefined,
      () => context.httpEnvironments.deleteEnvironment,
    ],
    [
      'POST /http-environments/active',
      httpEnvironments,
      '/http-environments/active',
      'POST',
      { id: 1 },
      () => context.httpEnvironments.setActiveEnvironment,
    ],
    [
      'POST /tags',
      tags,
      '/tags',
      'POST',
      { name: 'test' },
      () => context.snippetTags.createTag,
    ],
    [
      'DELETE /tags/:id',
      tags,
      '/tags/1',
      'DELETE',
      undefined,
      () => context.snippetTags.deleteTag,
    ],
    [
      'POST /note-tags',
      noteTags,
      '/note-tags',
      'POST',
      { name: 'test' },
      () => context.noteTags.createTag,
    ],
    [
      'PATCH /note-tags/:id',
      noteTags,
      '/note-tags/1',
      'PATCH',
      { name: 'renamed' },
      () => context.noteTags.updateTag,
    ],
    [
      'DELETE /note-tags/:id',
      noteTags,
      '/note-tags/1',
      'DELETE',
      undefined,
      () => context.noteTags.deleteTag,
    ],
  ] as const)(
    '%s maps transient storage errors to 503',
    async (_label, routeApp, path, method, body, getMock) => {
      const app = new Elysia().use(routeApp)
      const mockFn = getMock()

      for (const [error, expectedMessage] of [
        [createBusyError(), 'Storage is temporarily busy'],
        [createCloudPendingError(), 'pending download'],
        [createHydratingError(), 'hydrating'],
      ] as const) {
        mockFn.mockImplementationOnce(() => {
          throw error
        })
        const response = await send(app, path, method, body)
        expect(response.status).toBe(503)
        expect(await response.json()).toEqual({ message: expectedMessage })
      }
    },
  )
})
