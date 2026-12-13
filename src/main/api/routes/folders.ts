import type { FoldersResponse, FoldersTree } from '../dto/folders'
import { Elysia } from 'elysia'
import { useStorage } from '../../storage'
import { commonAddResponse } from '../dto/common/response'
import { foldersDTO } from '../dto/folders'
import { mapStorageError } from '../storageError'

const app = new Elysia({ prefix: '/folders' })

app
  .use(foldersDTO)
  // Получение списка папок
  .get(
    '/',
    () => {
      const storage = useStorage()
      const result = storage.folders.getFolders()

      return result as FoldersResponse
    },
    {
      response: 'foldersResponse',
      detail: {
        tags: ['Folders'],
      },
    },
  )
  // Получение папок в виде древовидной структуры
  .get(
    '/tree',
    (): any => {
      const storage = useStorage()

      return storage.folders.getFoldersTree() as FoldersTree
    },
    {
      response: 'foldersTreeResponse',
      detail: {
        tags: ['Folders'],
      },
    },
  )
  // Добавление папки
  .post(
    '/',
    ({ body }) => {
      const storage = useStorage()
      try {
        const { id } = storage.folders.createFolder(body)

        return { id }
      }
      catch (error) {
        return mapStorageError(error)
      }
    },
    {
      body: 'foldersAdd',
      response: commonAddResponse,
      detail: {
        tags: ['Folders'],
      },
    },
  )
  // Обновление папки
  .patch(
    '/:id',
    ({ params, body, status }) => {
      const storage = useStorage()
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
      body: 'foldersUpdate',
      detail: {
        tags: ['Folders'],
      },
    },
  )
  // Удаление папки
  .delete(
    '/:id',
    ({ params, status }) => {
      const storage = useStorage()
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
        tags: ['Folders'],
      },
    },
  )

export default app
