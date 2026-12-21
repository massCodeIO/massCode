import type {
  HttpPaths,
  HttpState,
  HttpStateFile,
} from './types'
import fs from 'fs-extra'
import { pendingStateWriteByPath } from '../../runtime/cache'
import {
  discardPendingStateWrite,
  flushPendingStateWriteByPath,
} from '../../runtime/shared/stateWriter'
import {
  readSpaceState,
  writeSpaceState,
  writeSpaceStateImmediate,
} from '../../runtime/spaceState'
import {
  createDefaultHttpState,
  HTTP_STATE_VERSION,
  normalizeHttpState,
} from './stateNormalize'

export { createDefaultHttpState, HTTP_STATE_VERSION, normalizeHttpState } from './stateNormalize'

export function ensureHttpStateFile(paths: HttpPaths): void {
  fs.ensureDirSync(paths.httpRoot)

  // Ожидающая debounce-запись уже содержит актуальный state: перезапись
  // дефолтом потеряла бы индекс и environments, записанные за последние
  // мгновения до того, как файл впервые доехал до диска.
  if (pendingStateWriteByPath.has(paths.statePath)) {
    return
  }

  if (!fs.pathExistsSync(paths.statePath)) {
    writeSpaceState(paths.statePath, createDefaultHttpState())
  }
}

export function loadHttpState(paths: HttpPaths): HttpState {
  ensureHttpStateFile(paths)

  const raw = readSpaceState<HttpStateFile>(paths.statePath, {
    bypassCache: true,
  })
  return normalizeHttpState(raw)
}

function serializeHttpState(state: HttpState) {
  // Provisional state существует только пока .state.yaml не докачан из
  // облака: записать его — значит затереть настоящий индекс и environments
  // почти пустым состоянием.
  if (state.provisional) {
    return
  }

  state.version = Math.max(state.version, HTTP_STATE_VERSION)

  // Персистится явная схема: .state.yaml синхронизируется между
  // устройствами и не должен накапливать посторонние и runtime-поля.
  return {
    version: state.version,
    ...('history' in state ? { history: state.history } : {}),
    counters: state.counters,
    folders: state.folders,
    requests: state.requests.map(({ filePath, id, meta }) => ({
      filePath,
      id,
      ...(meta ? { meta } : {}),
    })),
    environments: state.environments,
    activeEnvironmentId: state.activeEnvironmentId,
  }
}

export function saveHttpState(paths: HttpPaths, state: HttpState): void {
  if (state.provisional) {
    return
  }

  writeSpaceState(paths.statePath, serializeHttpState(state))
}

export function saveHttpStateImmediate(
  paths: HttpPaths,
  state: HttpState,
): void {
  if (state.provisional) {
    throw new Error('VAULT_HYDRATING: HTTP state is not available yet')
  }

  writeSpaceStateImmediate(paths.statePath, serializeHttpState(state))
  if (pendingStateWriteByPath.has(paths.statePath)) {
    throw new Error(`HTTP_STATE_FLUSH_UNRESOLVED: ${paths.statePath}`)
  }
}

export function flushPendingHttpStateWrite(paths: HttpPaths): void {
  flushPendingStateWriteByPath(paths.statePath)
}

export function discardPendingHttpStateWrite(paths: HttpPaths): void {
  discardPendingStateWrite(paths.statePath)
}
