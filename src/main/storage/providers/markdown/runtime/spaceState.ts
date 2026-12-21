import fs from 'fs-extra'
import yaml from 'js-yaml'
import { pendingStateWriteByPath, stateContentCacheByPath } from './cache'
import {
  isCloudFileNotDownloadedError,
  readVaultTextFileSync,
} from './shared/guardedRead'
import { scheduleStateFlush } from './shared/stateWriter'

export function readSpaceState<T>(
  statePath: string,
  options?: { bypassCache?: boolean, fresh?: boolean },
): T | null {
  const pending = pendingStateWriteByPath.get(statePath)
  if (pending !== undefined) {
    try {
      const parsed = yaml.load(pending, { schema: yaml.JSON_SCHEMA })
      return parsed && typeof parsed === 'object' ? (parsed as T) : null
    }
    catch {
      return null
    }
  }

  if (options?.fresh || options?.bypassCache)
    stateContentCacheByPath.delete(statePath)

  const cached = stateContentCacheByPath.get(statePath)
  if (cached !== undefined) {
    try {
      const parsed = yaml.load(cached, { schema: yaml.JSON_SCHEMA })
      return parsed && typeof parsed === 'object' ? (parsed as T) : null
    }
    catch {
      return null
    }
  }

  if (!fs.pathExistsSync(statePath)) {
    return null
  }

  try {
    // Guarded-чтение: недокачанный state-файл прерывает чтение ошибкой,
    // потому что null здесь означал бы «state нет» и привёл бы к записи
    // дефолтного state поверх ещё не скачанной облачной версии.
    const content = readVaultTextFileSync(statePath)
    const parsed = yaml.load(content, { schema: yaml.JSON_SCHEMA })
    if (options?.fresh && (!parsed || typeof parsed !== 'object')) {
      throw new Error(`Invalid space state: ${statePath}`)
    }
    stateContentCacheByPath.set(statePath, content)
    return parsed && typeof parsed === 'object' ? (parsed as T) : null
  }
  catch (error) {
    if (options?.fresh || isCloudFileNotDownloadedError(error)) {
      throw error
    }

    return null
  }
}

function serializeToYaml(data: unknown): string {
  return yaml.dump(data, {
    lineWidth: -1,
    noRefs: true,
    sortKeys: false,
  })
}

export function writeSpaceState(statePath: string, data: unknown): void {
  const content = serializeToYaml(data)
  scheduleStateFlush(statePath, content)
}

export function writeSpaceStateImmediate(
  statePath: string,
  data: unknown,
): void {
  const content = serializeToYaml(data)
  scheduleStateFlush(statePath, content, { immediate: true })
}
