import type {
  SnippetItemResponse,
  SnippetsCountsResponse,
  SnippetsResponse,
} from '../dto/snippets'
import Elysia from 'elysia'
import { useStorage } from '../../storage'
import {
  commonAddResponse,
  commonMessageResponse,
} from '../dto/common/response'
import { snippetsDTO } from '../dto/snippets'
import { toSnippetListItem } from '../listItems'
import { mapStorageError } from '../storageError'

const app = new Elysia({ prefix: '/snippets' })

app
  .use(snippetsDTO)
  // Получение списка сниппетов c возможностью фильтрации
  .get(
    '/',
    async ({ query }) => {
      const storage = useStorage()
      const result
        = query.search
          && !query.searchNameOnly
          && storage.snippets.getSnippetsAsync
          ? await storage.snippets.getSnippetsAsync(query)
          : storage.snippets.getSnippets(query)

      return result.map(toSnippetListItem) as SnippetsResponse
    },
    {
      query: 'snippetsQuery',
      response: 'snippetsResponse',
      detail: {
        tags: ['Snippets'],
      },
    },
  )
  // Получение кол-ва сниппетов
  .get(
    '/counts',
    () => {
      const storage = useStorage()
      return storage.snippets.getSnippetsCounts() as SnippetsCountsResponse
    },
    {
      response: 'snippetsCountsResponse',
      detail: {
        tags: ['Snippets'],
      },
    },
  )
  .get(
    '/:id',
    ({ params, status }) => {
      const storage = useStorage()
      const snippet = storage.snippets.getSnippetById(Number(params.id))

      if (!snippet) {
        return status(404, { message: 'Snippet not found' })
      }

      return snippet as SnippetItemResponse
    },
    {
      response: {
        200: 'snippetItemResponse',
        404: commonMessageResponse,
      },
      detail: {
        tags: ['Snippets'],
      },
    },
  )
  // Создание сниппета
  .post(
    '/',
    ({ body }) => {
      const storage = useStorage()
      try {
        const { id } = storage.snippets.createSnippet(body)

        return { id }
      }
      catch (error) {
        return mapStorageError(error)
      }
    },
    {
      body: 'snippetsAdd',
      response: commonAddResponse,
      detail: {
        tags: ['Snippets'],
      },
    },
  )
  // Добавление содержимого сниппета
  .post(
    '/:id/contents',
    ({ params, body }) => {
      const storage = useStorage()
      try {
        const { id } = storage.snippets.createSnippetContent(
          Number(params.id),
          body,
        )

        return { id }
      }
      catch (error) {
        return mapStorageError(error)
      }
    },
    {
      body: 'snippetContentsAdd',
      response: commonAddResponse,
      detail: {
        tags: ['Snippets'],
      },
    },
  )
  // Обновление сниппета
  .patch(
    '/:id',
    ({ params, body, status }) => {
      const storage = useStorage()
      try {
        const { invalidInput, notFound } = storage.snippets.updateSnippet(
          Number(params.id),
          body,
        )

        if (invalidInput) {
          return status(400, { message: 'Need at least one field to update' })
        }

        if (notFound) {
          return status(404, { message: 'Snippet not found' })
        }

        return { message: 'Snippet updated' }
      }
      catch (error) {
        return mapStorageError(error)
      }
    },
    {
      body: 'snippetsUpdate',
      detail: {
        tags: ['Snippets'],
      },
    },
  )
  .patch(
    '/:id/contents/order',
    ({ params, body }) => {
      try {
        useStorage().snippets.reorderSnippetContents(
          Number(params.id),
          body.contentIds,
        )
        return { message: 'Snippet contents reordered' }
      }
      catch (error) {
        return mapStorageError(error)
      }
    },
    {
      body: 'snippetContentsOrder',
      error: ({ code, status }) => {
        if (code === 'VALIDATION') {
          return status(400, {
            message: 'Expected positive integer content IDs',
          })
        }
      },
      response: {
        200: commonMessageResponse,
        400: commonMessageResponse,
        404: commonMessageResponse,
        503: commonMessageResponse,
      },
      detail: { tags: ['Snippets'] },
    },
  )
  // Обновление содержимого сниппета
  .patch(
    '/:id/contents/:contentId',
    ({ params, body, status }) => {
      const storage = useStorage()
      try {
        const { invalidInput, notFound, parentNotFound }
          = storage.snippets.updateSnippetContent(
            Number(params.id),
            Number(params.contentId),
            body,
          )

        if (invalidInput) {
          return status(400, { message: 'Need at least one field to update' })
        }

        if (notFound) {
          return status(404, { message: 'Snippet content not found' })
        }

        if (parentNotFound) {
          return status(404, { message: 'Snippet not found' })
        }

        return { message: 'Snippet content updated' }
      }
      catch (error) {
        return mapStorageError(error)
      }
    },
    {
      body: 'snippetContentsUpdate',
      detail: {
        tags: ['Snippets'],
      },
    },
  )
  // Добавление тега к сниппету
  .post(
    '/:id/tags/:tagId',
    ({ params, status }) => {
      const storage = useStorage()
      try {
        const { snippetFound, tagFound } = storage.snippets.addTagToSnippet(
          Number(params.id),
          Number(params.tagId),
        )

        if (!snippetFound) {
          return status(404, { message: 'Snippet not found' })
        }

        if (!tagFound) {
          return status(404, { message: 'Tag not found' })
        }

        return { message: 'Tag added to snippet' }
      }
      catch (error) {
        return mapStorageError(error)
      }
    },
    {
      detail: {
        tags: ['Snippets'],
      },
    },
  )
  // Удаление тега из сниппета
  .delete(
    '/:id/tags/:tagId',
    ({ params, status }) => {
      const storage = useStorage()
      try {
        const { snippetFound, tagFound, relationFound }
          = storage.snippets.deleteTagFromSnippet(
            Number(params.id),
            Number(params.tagId),
          )

        if (!snippetFound) {
          return status(404, { message: 'Snippet not found' })
        }

        if (!tagFound) {
          return status(404, { message: 'Tag not found' })
        }

        if (!relationFound) {
          return status(404, {
            message: 'Tag is not associated with this snippet',
          })
        }

        return { message: 'Tag removed from snippet' }
      }
      catch (error) {
        return mapStorageError(error)
      }
    },
    {
      detail: {
        tags: ['Snippets'],
      },
    },
  )
  // Удаление сниппета
  .delete(
    '/:id',
    ({ params, status }) => {
      const storage = useStorage()
      try {
        const { deleted } = storage.snippets.deleteSnippet(Number(params.id))

        if (!deleted) {
          return status(404, { message: 'Snippet not found' })
        }

        return { message: 'Snippet deleted' }
      }
      catch (error) {
        return mapStorageError(error)
      }
    },
    {
      detail: {
        tags: ['Snippets'],
      },
    },
  )
  // Удаление всех сниппетов в корзине
  .delete(
    '/trash',
    ({ status }) => {
      const storage = useStorage()
      try {
        const { deletedCount } = storage.snippets.emptyTrash()

        if (!deletedCount) {
          return status(404, { message: 'No snippets in trash' })
        }

        return {
          message: `Successfully emptied trash: ${deletedCount} snippet(s) deleted`,
        }
      }
      catch (error) {
        return mapStorageError(error)
      }
    },
    {
      detail: {
        tags: ['Snippets'],
      },
    },
  )
  // Удаление содержимого сниппета
  .delete(
    '/:id/contents/:contentId',
    ({ params, status }) => {
      const storage = useStorage()
      try {
        const { deleted } = storage.snippets.deleteSnippetContent(
          Number(params.id),
          Number(params.contentId),
        )

        if (!deleted) {
          return status(404, { message: 'Snippet content not found' })
        }

        return { message: 'Snippet content deleted' }
      }
      catch (error) {
        return mapStorageError(error)
      }
    },
    {
      detail: {
        tags: ['Snippets'],
      },
    },
  )

export default app
