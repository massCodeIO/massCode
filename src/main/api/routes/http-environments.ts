import type { HttpEnvironmentsResponse } from '../dto/http-environments'
import { Elysia } from 'elysia'
import {
  deleteEnvironmentSecrets,
  getUsableSecretKeys,
} from '../../http/secrets'
import { useHttpStorage } from '../../storage'
import { log } from '../../utils'
import { commonAddResponse } from '../dto/common/response'
import { httpEnvironmentsDTO } from '../dto/http-environments'
import { mapStorageError } from '../storageError'

const app = new Elysia({ prefix: '/http-environments' })

app
  .use(httpEnvironmentsDTO)
  .get(
    '/',
    () => {
      const storage = useHttpStorage()
      const items = storage.environments.getEnvironments().map((env) => {
        const secretKeys = env.secretKeys ?? []
        const storedKeys = new Set(
          getUsableSecretKeys(env.secretStorageId ?? String(env.id)),
        )
        const variables = Object.fromEntries(
          Object.entries(env.variables).filter(
            ([key]) => !secretKeys.includes(key),
          ),
        )

        return {
          id: env.id,
          name: env.name,
          variables,
          secretKeys,
          missingSecretKeys: secretKeys.filter(key => !storedKeys.has(key)),
          createdAt: env.createdAt,
          updatedAt: env.updatedAt,
        }
      })
      const activeId = storage.environments.getActiveEnvironmentId()

      return { activeId, items } as HttpEnvironmentsResponse
    },
    {
      response: 'httpEnvironmentsResponse',
      detail: {
        tags: ['HTTP Environments'],
      },
    },
  )
  .post(
    '/',
    ({ body }) => {
      const storage = useHttpStorage()
      try {
        const { id } = storage.environments.createEnvironment(body)

        return { id }
      }
      catch (error) {
        return mapStorageError(error)
      }
    },
    {
      body: 'httpEnvironmentsAdd',
      response: commonAddResponse,
      detail: {
        tags: ['HTTP Environments'],
      },
    },
  )
  .patch(
    '/:id',
    ({ params, body, status }) => {
      const storage = useHttpStorage()
      try {
        const { invalidInput, notFound }
          = storage.environments.updateEnvironment(Number(params.id), body)

        if (invalidInput) {
          return status(400, { message: 'Need at least one field to update' })
        }

        if (notFound) {
          return status(404, { message: 'Environment not found' })
        }

        return { message: 'Environment updated' }
      }
      catch (error) {
        return mapStorageError(error)
      }
    },
    {
      body: 'httpEnvironmentsUpdate',
      detail: {
        tags: ['HTTP Environments'],
      },
    },
  )
  .delete(
    '/:id',
    ({ params, status }) => {
      const storage = useHttpStorage()
      const id = Number(params.id)
      let deleted: boolean
      let secretScopeId: string | undefined
      try {
        ({ deleted, secretScopeId } = storage.environments.deleteEnvironment(id))
      }
      catch (error) {
        return mapStorageError(error)
      }

      if (!deleted) {
        return status(404, { message: 'Environment not found' })
      }

      try {
        deleteEnvironmentSecrets(secretScopeId!)
      }
      catch (error) {
        log('http:delete-environment-secrets-cleanup', error)
      }

      return { message: 'Environment deleted' }
    },
    {
      detail: {
        tags: ['HTTP Environments'],
      },
    },
  )
  .post(
    '/active',
    ({ body, status }) => {
      const storage = useHttpStorage()
      try {
        const { notFound } = storage.environments.setActiveEnvironment(body.id)

        if (notFound) {
          return status(404, { message: 'Environment not found' })
        }

        return { message: 'Active environment set' }
      }
      catch (error) {
        return mapStorageError(error)
      }
    },
    {
      body: 'httpEnvironmentsSetActive',
      detail: {
        tags: ['HTTP Environments'],
      },
    },
  )

export default app
