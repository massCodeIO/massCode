import type {
  HttpFolderRecord,
  HttpFolderTreeRecord,
} from '../../storage/providers/markdown/http/runtime/types'
import type { HttpFoldersResponse, HttpFoldersTree } from '../dto/http-folders'
import { Elysia } from 'elysia'
import { httpCollectionSchema } from '../../../shared/httpCollection'
import { useHttpStorage } from '../../storage'
import { commonAddResponse } from '../dto/common/response'
import { httpFoldersDTO } from '../dto/http-folders'
import { mapStorageError } from '../storageError'

const app = new Elysia({ prefix: '/http-folders' })

function projectFolder(folder: HttpFolderRecord | HttpFolderTreeRecord): any {
  const parsed
    = folder.collectionConfig === undefined
      ? undefined
      : httpCollectionSchema.safeParse(folder.collectionConfig)
  const valid = !parsed || parsed.success
  return {
    ...folder,
    ...(parsed
      ? {
          collectionConfig: valid && parsed.success ? parsed.data : null,
          collectionConfigState: valid ? 'ready' : 'invalid',
        }
      : {}),
    ...('children' in folder
      ? { children: folder.children.map(projectFolder) }
      : {}),
  }
}

app
  .use(httpFoldersDTO)
  .get(
    '/',
    () => {
      const storage = useHttpStorage()
      const result = storage.folders.getFolders()

      return result.map(projectFolder) as HttpFoldersResponse
    },
    {
      response: 'httpFoldersResponse',
      detail: {
        tags: ['HTTP Folders'],
      },
    },
  )
  .get(
    '/tree',
    (): any => {
      const storage = useHttpStorage()

      return storage.folders
        .getFoldersTree()
        .map(projectFolder) as HttpFoldersTree
    },
    {
      response: 'httpFoldersTreeResponse',
      detail: {
        tags: ['HTTP Folders'],
      },
    },
  )
  .post(
    '/',
    ({ body }) => {
      const storage = useHttpStorage()
      try {
        const { id } = storage.folders.createFolder(body)

        return { id }
      }
      catch (error) {
        return mapStorageError(error)
      }
    },
    {
      body: 'httpFoldersAdd',
      response: commonAddResponse,
      detail: {
        tags: ['HTTP Folders'],
      },
    },
  )
  .patch(
    '/:id',
    ({ params, body, status }) => {
      const storage = useHttpStorage()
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
      body: 'httpFoldersUpdate',
      detail: {
        tags: ['HTTP Folders'],
      },
    },
  )
  .delete(
    '/:id',
    ({ params, status }) => {
      const storage = useHttpStorage()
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
        tags: ['HTTP Folders'],
      },
    },
  )

export default app
