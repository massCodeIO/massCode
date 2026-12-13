import type { NoteFoldersResponse, NoteFoldersTree } from '../dto/note-folders'
import { Elysia } from 'elysia'
import { useNotesStorage } from '../../storage'
import { commonAddResponse } from '../dto/common/response'
import { noteFoldersDTO } from '../dto/note-folders'
import { mapStorageError } from '../storageError'

const app = new Elysia({ prefix: '/note-folders' })

app
  .use(noteFoldersDTO)
  .get(
    '/',
    () => {
      const storage = useNotesStorage()
      const result = storage.folders.getFolders()

      return result as NoteFoldersResponse
    },
    {
      response: 'noteFoldersResponse',
      detail: {
        tags: ['Note Folders'],
      },
    },
  )
  .get(
    '/tree',
    (): any => {
      const storage = useNotesStorage()

      return storage.folders.getFoldersTree() as NoteFoldersTree
    },
    {
      response: 'noteFoldersTreeResponse',
      detail: {
        tags: ['Note Folders'],
      },
    },
  )
  .post(
    '/',
    ({ body }) => {
      const storage = useNotesStorage()
      try {
        const { id } = storage.folders.createFolder(body)

        return { id }
      }
      catch (error) {
        return mapStorageError(error)
      }
    },
    {
      body: 'noteFoldersAdd',
      response: commonAddResponse,
      detail: {
        tags: ['Note Folders'],
      },
    },
  )
  .patch(
    '/:id',
    ({ params, body, status }) => {
      const storage = useNotesStorage()
      try {
        const { invalidInput, notFound } = storage.folders.updateFolder(
          Number(params.id),
          body,
        )

        if (invalidInput) {
          return status(400, { message: 'Need at least one field to update' })
        }

        if (notFound) {
          return status(404, { message: 'Folder not found' })
        }

        return { message: 'Folder updated' }
      }
      catch (error) {
        return mapStorageError(error)
      }
    },
    {
      body: 'noteFoldersUpdate',
      detail: {
        tags: ['Note Folders'],
      },
    },
  )
  .delete(
    '/:id',
    ({ params, status }) => {
      const storage = useNotesStorage()
      try {
        const { deleted } = storage.folders.deleteFolder(Number(params.id))

        if (!deleted) {
          return status(404, { message: 'Folder not found' })
        }

        return { message: 'Folder deleted' }
      }
      catch (error) {
        return mapStorageError(error)
      }
    },
    {
      detail: {
        tags: ['Note Folders'],
      },
    },
  )

export default app
