import type {
  HttpCounters,
  HttpEnvironmentRecord,
  HttpFolderRecord,
  HttpState,
  HttpStateFile,
} from './types'

// Версия 2: записи requests несут денормализованные метаданные списка и
// stat-сигнатуру (`meta`). Записи без meta (v1) дозаполняются организно:
// файл читается один раз при первом скане и метаданные попадают в индекс.
export const HTTP_STATE_VERSION = 2

export function createDefaultHttpState(): HttpState {
  return {
    version: HTTP_STATE_VERSION,
    counters: {
      folderId: 0,
      requestId: 0,
      environmentId: 0,
    },
    folders: [],
    requests: [],
    environments: [],
    activeEnvironmentId: null,
  }
}

function normalizeCounters(
  raw: Partial<HttpCounters> | undefined,
): HttpCounters {
  const defaults = createDefaultHttpState().counters
  return {
    folderId:
      typeof raw?.folderId === 'number' ? raw.folderId : defaults.folderId,
    requestId:
      typeof raw?.requestId === 'number' ? raw.requestId : defaults.requestId,
    environmentId:
      typeof raw?.environmentId === 'number'
        ? raw.environmentId
        : defaults.environmentId,
  }
}

function normalizeFolders(raw: HttpStateFile['folders']): HttpFolderRecord[] {
  if (!Array.isArray(raw))
    return []

  return raw.map(folder => ({
    ...folder,
    icon:
      folder.icon === null
        ? null
        : typeof folder.icon === 'string'
          ? folder.icon
          : null,
  }))
}

function normalizeEnvironments(
  raw: HttpStateFile['environments'],
): HttpEnvironmentRecord[] {
  if (!Array.isArray(raw))
    return []

  return raw.map((env) => {
    const secretKeys = Array.isArray(env.secretKeys)
      ? [
          ...new Set(
            env.secretKeys.filter(
              (key): key is string => typeof key === 'string' && !!key.trim(),
            ),
          ),
        ]
      : []

    return {
      ...env,
      ...(typeof env.secretStorageId === 'string' && env.secretStorageId.trim()
        ? { secretStorageId: env.secretStorageId }
        : { secretStorageId: undefined }),
      variables: Object.fromEntries(
        Object.entries(env.variables ?? {}).filter(
          ([key]) => !secretKeys.includes(key),
        ),
      ),
      ...(secretKeys.length > 0 ? { secretKeys } : {}),
    }
  })
}

export function normalizeHttpState(
  raw: HttpStateFile | null | undefined,
): HttpState {
  const defaults = createDefaultHttpState()

  if (!raw || typeof raw !== 'object') {
    return defaults
  }

  return {
    version: typeof raw.version === 'number' ? raw.version : defaults.version,
    ...('history' in raw ? { history: raw.history } : {}),
    counters: normalizeCounters(raw.counters),
    folders: normalizeFolders(raw.folders),
    requests: Array.isArray(raw.requests) ? raw.requests : [],
    environments: normalizeEnvironments(raw.environments),
    activeEnvironmentId:
      typeof raw.activeEnvironmentId === 'number'
        ? raw.activeEnvironmentId
        : null,
  }
}
