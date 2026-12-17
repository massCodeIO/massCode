import type { HttpRuntimeRead } from '../../../../../../shared/httpRuntime'
import { createHash } from 'node:crypto'
import YAML from 'js-yaml'
import {
  emptyHttpRuntime,
  isHttpRuntime,
} from '../../../../../../shared/httpRuntime'

export function httpRuntimeRevision(value: unknown): string {
  return value === undefined
    ? 'missing'
    : createHash('sha256').update(YAML.dump(value)).digest('hex')
}

export function classifyHttpRuntime(value: unknown): HttpRuntimeRead {
  if (value === undefined) {
    return {
      runtime: emptyHttpRuntime(),
      runtimeState: 'ready',
      runtimeRevision: 'missing',
    }
  }
  if (
    value
    && typeof value === 'object'
    && 'version' in value
    && value.version !== 1
    && value.version !== 2
  ) {
    return {
      runtime: null,
      runtimeState: 'unsupported',
      runtimeRevision: null,
    }
  }
  return isHttpRuntime(value)
    ? {
        runtime: value,
        runtimeState: 'ready',
        runtimeRevision: httpRuntimeRevision(value),
      }
    : { runtime: null, runtimeState: 'invalid', runtimeRevision: null }
}
