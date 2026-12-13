import type {
  HttpRequestItemResponse,
  HttpRequestsResponse,
} from '../dto/http-requests'
import { Elysia } from 'elysia'
import { isHttpRuntime } from '../../../shared/httpRuntime'
import { useHttpStorage } from '../../storage'
import {
  commonAddResponse,
  commonMessageResponse,
} from '../dto/common/response'
import { httpRequestsDTO } from '../dto/http-requests'
import { toHttpRequestListItem } from '../listItems'
import { mapStorageError } from '../storageError'

const app = new Elysia({ prefix: '/http-requests' })

app
  .use(httpRequestsDTO)
  .get(
    '/',
    ({ query }) => {
      const storage = useHttpStorage()
      const result = storage.requests.getRequests(query)

      return result.map(toHttpRequestListItem) as HttpRequestsResponse
    },
    {
      query: 'httpRequestsQuery',
      response: 'httpRequestsResponse',
      detail: {
        tags: ['HTTP Requests'],
      },
    },
  )
  .get(
    '/:id',
    ({ params, status }) => {
      const storage = useHttpStorage()
      const request = storage.requests.getRequestById(Number(params.id))

      if (!request) {
        return status(404, { message: 'Request not found' })
      }

      return request as HttpRequestItemResponse
    },
    {
      response: {
        200: 'httpRequestItemResponse',
        404: commonMessageResponse,
      },
      detail: {
        tags: ['HTTP Requests'],
      },
    },
  )
  .post(
    '/',
    ({ body }) => {
      const storage = useHttpStorage()
      try {
        const { id } = storage.requests.createRequest(body)

        return { id }
      }
      catch (error) {
        return mapStorageError(error)
      }
    },
    {
      body: 'httpRequestsAdd',
      response: commonAddResponse,
      detail: {
        tags: ['HTTP Requests'],
      },
    },
  )
  .put(
    '/:id/runtime',
    ({ params, body, status }) => {
      if (!isHttpRuntime(body.runtime))
        return status(400, { message: 'Invalid runtime rules' })
      try {
        const { notFound, runtimeRevision }
          = useHttpStorage().requests.updateRuntime(
            Number(params.id),
            body.runtime,
            body.expectedRevision,
          )
        if (notFound)
          return status(404, { message: 'Request not found' })
        return { runtimeRevision: runtimeRevision! }
      }
      catch {
        return status(409, {
          message: 'Runtime unavailable or changed on disk',
        })
      }
    },
    {
      body: 'httpRuntimeSave',
      response: {
        200: 'httpRuntimeSaveResponse',
        400: commonMessageResponse,
        404: commonMessageResponse,
        409: commonMessageResponse,
      },
      detail: { tags: ['HTTP Requests'] },
    },
  )
  .patch(
    '/:id',
    ({ params, body, status }) => {
      const storage = useHttpStorage()
      try {
        const { invalidInput, notFound, contentRevision }
          = storage.requests.updateRequest(Number(params.id), body)

        if (invalidInput) {
          return status(400, { message: 'Need at least one field to update' })
        }

        if (notFound) {
          return status(404, { message: 'Request not found' })
        }

        return {
          message: 'Request updated',
          contentRevision: contentRevision!,
        }
      }
      catch (error) {
        return mapStorageError(error)
      }
    },
    {
      body: 'httpRequestsUpdate',
      response: {
        200: 'httpRequestsUpdateResponse',
        400: commonMessageResponse,
        404: commonMessageResponse,
        409: commonMessageResponse,
        500: commonMessageResponse,
        503: commonMessageResponse,
      },
      detail: {
        tags: ['HTTP Requests'],
      },
    },
  )
  .delete(
    '/trash',
    ({ status }) => {
      const storage = useHttpStorage()
      try {
        const { deletedCount } = storage.requests.emptyTrash()

        if (!deletedCount) {
          return status(404, { message: 'No HTTP requests in trash' })
        }

        return {
          message: `Successfully emptied trash: ${deletedCount} request(s) deleted`,
        }
      }
      catch (error) {
        return mapStorageError(error)
      }
    },
    {
      detail: {
        tags: ['HTTP Requests'],
      },
    },
  )
  .delete(
    '/:id',
    ({ params, status }) => {
      const storage = useHttpStorage()
      try {
        const { deleted } = storage.requests.deleteRequest(Number(params.id))

        if (!deleted) {
          return status(404, { message: 'Request not found' })
        }

        return { message: 'Request deleted' }
      }
      catch (error) {
        return mapStorageError(error)
      }
    },
    {
      detail: {
        tags: ['HTTP Requests'],
      },
    },
  )

export default app
