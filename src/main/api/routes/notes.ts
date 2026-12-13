import type { NoteItemResponse, NotesResponse } from '../dto/notes'
import Elysia from 'elysia'
import { useNotesStorage } from '../../storage'
import { runTasksCleanupNow } from '../../tasks'
import {
  commonAddResponse,
  commonMessageResponse,
} from '../dto/common/response'
import { notesDTO } from '../dto/notes'
import { toNoteListItem } from '../listItems'
import { mapStorageError } from '../storageError'

const app = new Elysia({ prefix: '/notes' })

app
  .use(notesDTO)
  .get(
    '/',
    async ({ query }) => {
      const storage = useNotesStorage()
      const result
        = query.search && !query.searchNameOnly && storage.notes.getNotesAsync
          ? await storage.notes.getNotesAsync(query)
          : storage.notes.getNotes(query)

      return result.map(toNoteListItem) as NotesResponse
    },
    {
      query: 'notesQuery',
      response: 'notesResponse',
      detail: {
        tags: ['Notes'],
      },
    },
  )
  .get(
    '/counts',
    () => {
      const storage = useNotesStorage()
      return storage.notes.getNotesCounts()
    },
    {
      response: 'notesCountsResponse',
      detail: {
        tags: ['Notes'],
      },
    },
  )
  .get(
    '/:id',
    ({ params, status }) => {
      const storage = useNotesStorage()
      const note = storage.notes.getNoteById(Number(params.id))

      if (!note) {
        return status(404, { message: 'Note not found' })
      }

      return note as NoteItemResponse
    },
    {
      response: {
        200: 'noteItemResponse',
        404: commonMessageResponse,
      },
      detail: {
        tags: ['Notes'],
      },
    },
  )
  .post(
    '/',
    ({ body }) => {
      const storage = useNotesStorage()
      try {
        const { id } = storage.notes.createNote(body)

        return { id }
      }
      catch (error) {
        return mapStorageError(error)
      }
    },
    {
      body: 'notesAdd',
      response: commonAddResponse,
      detail: {
        tags: ['Notes'],
      },
    },
  )
  .patch(
    '/:id',
    ({ params, body, status }) => {
      const storage = useNotesStorage()
      try {
        const { invalidInput, notFound } = storage.notes.updateNote(
          Number(params.id),
          body,
        )

        if (invalidInput) {
          return status(400, { message: 'Need at least one field to update' })
        }

        if (notFound) {
          return status(404, { message: 'Note not found' })
        }

        return { message: 'Note updated' }
      }
      catch (error) {
        return mapStorageError(error)
      }
    },
    {
      body: 'notesUpdate',
      detail: {
        tags: ['Notes'],
      },
    },
  )
  .patch(
    '/:id/content',
    ({ params, body, status }) => {
      const storage = useNotesStorage()
      try {
        const { notFound } = storage.notes.updateNoteContent(
          Number(params.id),
          body.content,
        )

        if (notFound) {
          return status(404, { message: 'Note not found' })
        }

        return { message: 'Note content updated' }
      }
      catch (error) {
        return mapStorageError(error)
      }
    },
    {
      body: 'notesContentUpdate',
      detail: {
        tags: ['Notes'],
      },
    },
  )
  .patch(
    '/:id/properties',
    ({ params, body, status }) => {
      const storage = useNotesStorage()
      try {
        const { invalidInput, notFound } = storage.notes.updateNoteProperties(
          Number(params.id),
          body,
        )

        if (invalidInput) {
          return status(400, { message: 'Need at least one field to update' })
        }

        if (notFound) {
          return status(404, { message: 'Note not found' })
        }

        return { message: 'Note properties updated' }
      }
      catch (error) {
        return mapStorageError(error)
      }
    },
    {
      body: 'notePropertiesUpdate',
      detail: {
        tags: ['Notes'],
      },
    },
  )
  .post(
    '/:id/tags/:tagId',
    ({ params, status }) => {
      const storage = useNotesStorage()
      try {
        const { noteFound, tagFound } = storage.notes.addTagToNote(
          Number(params.id),
          Number(params.tagId),
        )

        if (!noteFound) {
          return status(404, { message: 'Note not found' })
        }

        if (!tagFound) {
          return status(404, { message: 'Tag not found' })
        }

        return { message: 'Tag added to note' }
      }
      catch (error) {
        return mapStorageError(error)
      }
    },
    {
      detail: {
        tags: ['Notes'],
      },
    },
  )
  .delete(
    '/:id/tags/:tagId',
    ({ params, status }) => {
      const storage = useNotesStorage()
      try {
        const { noteFound, tagFound, relationFound }
          = storage.notes.deleteTagFromNote(
            Number(params.id),
            Number(params.tagId),
          )

        if (!noteFound) {
          return status(404, { message: 'Note not found' })
        }

        if (!tagFound) {
          return status(404, { message: 'Tag not found' })
        }

        if (!relationFound) {
          return status(404, {
            message: 'Tag is not associated with this note',
          })
        }

        return { message: 'Tag removed from note' }
      }
      catch (error) {
        return mapStorageError(error)
      }
    },
    {
      detail: {
        tags: ['Notes'],
      },
    },
  )
  .delete(
    '/:id',
    ({ params, status }) => {
      const storage = useNotesStorage()
      try {
        const { deleted } = storage.notes.deleteNote(Number(params.id))

        if (!deleted) {
          return status(404, { message: 'Note not found' })
        }

        return { message: 'Note deleted' }
      }
      catch (error) {
        return mapStorageError(error)
      }
    },
    {
      detail: {
        tags: ['Notes'],
      },
    },
  )
  .delete(
    '/trash',
    ({ status }) => {
      const storage = useNotesStorage()
      try {
        const { deletedCount } = storage.notes.emptyTrash()

        if (!deletedCount) {
          return status(404, { message: 'No notes in trash' })
        }

        return {
          message: `Successfully emptied trash: ${deletedCount} note(s) deleted`,
        }
      }
      catch (error) {
        return mapStorageError(error)
      }
    },
    {
      detail: {
        tags: ['Notes'],
      },
    },
  )
  .post(
    '/tasks/cleanup',
    () => {
      try {
        const count = runTasksCleanupNow()
        return { count }
      }
      catch (error) {
        return mapStorageError(error)
      }
    },
    {
      response: 'notesTasksCleanupResponse',
      detail: {
        tags: ['Notes'],
      },
    },
  )

export default app
