import type { HttpRequestRecord } from './types'
import path from 'node:path'
import fs from 'fs-extra'
import yaml from 'js-yaml'
import { log } from '../../../../../utils'
import { enqueueCloudDownload } from '../../cloudDownloads'
import { rememberAppFileChange } from '../../runtime/shared/appChanges'
import { writeFileAtomicSync } from '../../runtime/shared/atomicWrite'
import {
  getFileAvailability,
  markAppWrittenFileAsLocal,
} from '../../runtime/shared/cloudFiles'
import { throwCloudContentUnavailable } from '../../runtime/shared/cloudGuards'
import {
  parseRequestFile,
  splitFrontmatter,
} from './parse'

export {
  normalizeBodyType,
  normalizeMethod,
  parseRequestFile,
  splitFrontmatter,
} from './parse'
export type { ParsedRequestFile } from './parse'

export function serializeRequestFile(
  record: HttpRequestRecord,
  runtime?: unknown,
): string {
  const frontmatter = {
    id: record.id,
    name: record.name,
    folderId: record.folderId,
    protocol: record.protocol,
    method: record.method,
    url: record.url,
    headers: record.headers,
    query: record.query,
    bodyType: record.bodyType,
    body: record.body,
    formData: record.formData,
    auth: record.auth,
    isFavorites: record.isFavorites,
    isDeleted: record.isDeleted,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    runtime,
  }

  const text = yaml
    .dump(frontmatter, { lineWidth: -1, noRefs: true, sortKeys: false })
    .trim()

  if (!record.description) {
    return `---\n${text}\n---\n`
  }

  return `---\n${text}\n---\n${record.description}`
}

export function readRequestFile(
  httpRoot: string,
  filePath: string,
) {
  const absolutePath = path.join(httpRoot, filePath)
  const availability = getFileAvailability(absolutePath)

  if (!availability.exists) {
    return null
  }

  // Недокачанный файл не читается синхронно: он уходит в фоновую докачку,
  // после которой запрос появится через повторный sync.
  if (availability.isCloudPlaceholder) {
    enqueueCloudDownload(absolutePath)
    return null
  }

  const source = fs.readFileSync(absolutePath, 'utf8')
  return parseRequestFile(source)
}

// Дочитывает body и description записи, построенной из индекса. Остальные
// поля runtime-записи авторитетны и могут содержать ещё не сохранённые
// правки. Возвращает false, если содержимое сейчас недоступно
// (плейсхолдер, сбой чтения).
export function ensureRequestDetailsLoaded(
  httpRoot: string,
  record: HttpRequestRecord,
): boolean {
  if (record.pendingCloudDownload) {
    return false
  }

  if (!record.detailsPending) {
    return true
  }

  const absolutePath = path.join(httpRoot, record.filePath)
  const availability = getFileAvailability(absolutePath)

  if (!availability.exists) {
    return false
  }

  if (availability.isCloudPlaceholder) {
    enqueueCloudDownload(absolutePath)
    return false
  }

  let source: string
  try {
    source = fs.readFileSync(absolutePath, 'utf8')
  }
  catch (error) {
    log('storage:http:load-request-details', error)
    enqueueCloudDownload(absolutePath)
    return false
  }

  const parsed = parseRequestFile(source)
  record.body = parsed.normalized.body
  record.description = parsed.description
  delete record.detailsPending

  return true
}

const trustedMovedLocalWrite = Symbol('trusted-moved-local-write')

export function writeRequestFile(
  httpRoot: string,
  record: HttpRequestRecord,
  options?: {
    skipIfUnavailable?: boolean
    [trustedMovedLocalWrite]?: true
  },
): void {
  const absolutePath = path.join(httpRoot, record.filePath)
  const canWriteMovedLocalFile = options?.[trustedMovedLocalWrite] === true
  const availability = canWriteMovedLocalFile
    ? null
    : getFileAvailability(absolutePath)

  // Запись в недокачанный файл затёрла бы облачное содержимое: файл сначала
  // докачивается в фоне. По умолчанию сбой поднимается наверх: тихий пропуск
  // означал бы «принятую» правку, которую докачка затем молча перезапишет
  // облачным содержимым. Пропуск допустим только в необязательном write-back
  // scan-пути.
  if (record.pendingCloudDownload || availability?.isCloudPlaceholder) {
    enqueueCloudDownload(absolutePath)
    if (options?.skipIfUnavailable) {
      return
    }
    throwCloudContentUnavailable()
  }

  // Ленивая запись (body/description ещё не дочитаны из индекса): они
  // дочитываются перед сериализацией, иначе запись затёрла бы их пустыми.
  // Тихий пропуск записи потерял бы правку метаданных при следующем скане,
  // поэтому сбой поднимается наверх. В scan-путях (write-back после чтения)
  // запись уже прочитана и ветка недостижима.
  if (!ensureRequestDetailsLoaded(httpRoot, record)) {
    throwCloudContentUnavailable()
  }

  // Trusted move bypasses only the second availability classification. The
  // destination is still read by pathname before any mark/write: read failure
  // aborts without granting a zero-block exemption. This intentionally follows
  // the same provider trust boundary as Code/Notes; Node cannot atomically
  // guard against a same-inode dehydrate/replace between move and pathname I/O.
  const current
    = canWriteMovedLocalFile || availability?.exists
      ? fs.readFileSync(absolutePath, 'utf8')
      : null
  // Runtime is read from disk, not the lightweight list cache. Metadata edits
  // must preserve externally edited scripts, including unknown/invalid versions.
  const runtime
    = current === null
      ? undefined
      : splitFrontmatter(current).frontmatter.runtime
  const next = serializeRequestFile(record, runtime)
  if (current !== null) {
    if (current === next) {
      if (canWriteMovedLocalFile) {
        markAppWrittenFileAsLocal(absolutePath)
      }
      return
    }
  }

  fs.ensureDirSync(path.dirname(absolutePath))
  writeFileAtomicSync(absolutePath, next)
  rememberAppFileChange(absolutePath)
  markAppWrittenFileAsLocal(absolutePath)
}

export function writeVerifiedMovedLocalRequestFile(
  httpRoot: string,
  record: HttpRequestRecord,
): void {
  writeRequestFile(httpRoot, record, {
    [trustedMovedLocalWrite]: true,
  })
}
