import type { Dispatcher } from 'undici'
import type { HttpExecuteResult } from '../../../src/main/types/http'
import type { HttpRuntimeResult } from '../../../src/shared/httpRuntime'
import type {
  CliHttpRunReport,
  CliHttpRunStepReport,
  PreparedCliHttpRun,
  PreparedCliHttpStep,
} from './types'
import { Buffer } from 'node:buffer'
import { Pool } from 'undici'
import { HttpCookieJar } from '../../../src/main/http/cookies/jar'
import { cookieInterceptor, withHttpCookies } from '../../../src/main/http/cookies/transport'
import { collectAwsSigV4Secrets, signAwsSigV4 } from '../../../src/main/http/runtime/awsSigV4'
import { evaluateHttpRuntime } from '../../../src/main/http/runtime/evaluate'
import {
  applyAuth,
  buildBody,
  buildUrl,
  detectBodyKind,
  formatHttpRequestError,
  getContentType,
  interpolateRequest,
  maskSecretValues,
  readBodyCapped,
  toHeaderEntries,
  toHeadersObject,
} from '../../../src/main/http/runtime/requestBuilder'
import { createHttpDispatcher, requestWithRedirects } from '../../../src/main/http/runtime/transportCore'
import { applyHttpCollection, collectionVariables } from '../../../src/shared/httpCollection'
import { buildGraphqlBody, graphqlResponseState } from '../../../src/shared/httpGraphql'
import { resolveHttpTransport } from '../../../src/shared/httpTransport'
import { HTTP_SECRET_MASK } from '../../../src/shared/httpVariables'

export interface RunPreparedCliHttpOptions {
  continueOnFailure: boolean
  insecure: boolean
  timeoutMs?: number
}

function labelRuntimeResults(
  step: PreparedCliHttpStep,
  results: {
    assertions: HttpRuntimeResult[]
    extractions: HttpRuntimeResult[]
  },
): {
    assertions: HttpRuntimeResult[]
    extractions: HttpRuntimeResult[]
  } {
  const config = step.collectionConfig
  if (!config) {
    return results
  }

  const requestNames = new Set(
    step.requestRuntime.extractions.map(rule => rule.name),
  )
  const collectionExtractions = config.runtime.extractions.filter(
    rule => !requestNames.has(rule.name),
  ).length

  results.assertions.forEach((result, index) => {
    result.source
      = index < config.runtime.assertions.length ? 'collection' : 'request'
  })
  results.extractions.forEach((result, index) => {
    result.source = index < collectionExtractions ? 'collection' : 'request'
  })

  return results
}

function applyRunVariables(
  runVariables: Record<string, string>,
  values: Map<string, string | null>,
): void {
  for (const [name, value] of values) {
    if (value === null) {
      delete runVariables[name]
    }
    else {
      runVariables[name] = value
    }
  }
}

export async function runPreparedHttpCollection(
  prepared: PreparedCliHttpRun,
  options: RunPreparedCliHttpOptions,
): Promise<CliHttpRunReport> {
  const runStartedAt = performance.now()
  const runVariables: Record<string, string> = Object.create(null)
  const cookieJar = new HttpCookieJar()
  const dispatchers = new Map<string, Dispatcher>()
  const steps: CliHttpRunStepReport[] = []

  const getDispatcher = (
    protocolVersion: 'http1' | 'auto' | 'http2',
    skipCertificateVerification: boolean,
  ): Dispatcher => {
    const key = `${protocolVersion}:${skipCertificateVerification}`
    let dispatcher = dispatchers.get(key)
    if (!dispatcher) {
      dispatcher = createHttpDispatcher(
        {
          protocolVersion,
          skipCertificateVerification,
        },
        (origin, agentOptions) =>
          new Pool(origin, agentOptions).compose(cookieInterceptor),
      )
      dispatchers.set(key, dispatcher)
    }
    return dispatcher
  }

  try {
    let stopRemaining = false

    for (const step of prepared.steps) {
      if (stopRemaining) {
        steps.push({
          requestId: step.requestId,
          name: step.name,
          folderPath: step.folderPath,
          method: step.request.method,
          state: 'skipped',
          status: null,
          durationMs: null,
          assertions: [],
          extractions: [],
        })
        continue
      }

      const startedAtPerf = performance.now()
      const variables: Record<string, string> = {
        ...collectionVariables(step.collectionConfig),
        ...prepared.environmentVariables,
        ...prepared.secretVariables,
        ...runVariables,
      }
      const stepSecrets = [
        ...prepared.secretValues,
        ...Object.values(runVariables).filter(Boolean),
      ]
      const effectiveRequest = applyHttpCollection(step.request, step.collectionConfig)
      let interpolated = interpolateRequest(effectiveRequest, variables)
      stepSecrets.push(
        interpolated.auth.token ?? '',
        interpolated.auth.password ?? '',
        interpolated.auth.value ?? '',
        ...(interpolated.auth.type === 'basic' && interpolated.auth.password
          ? [
              Buffer.from(
                `${interpolated.auth.username ?? ''}:${interpolated.auth.password}`,
              ).toString('base64'),
            ]
          : []),
        ...collectAwsSigV4Secrets(interpolated.auth.awsSigV4),
      )

      const transport = resolveHttpTransport(
        {},
        step.requestRuntime.transport,
        interpolated.bodyType === 'graphql',
      )
      if (options.timeoutMs !== undefined) {
        transport.timeoutMs = options.timeoutMs
      }
      if (options.insecure) {
        transport.skipCertificateVerification = true
      }
      const timeoutMs = transport.timeoutMs
      const controller = new AbortController()
      const timer
        = timeoutMs > 0 ? setTimeout(() => controller.abort(), timeoutMs) : undefined

      let finalUrl = ''

      try {
        if (interpolated.bodyType === 'graphql') {
          if (interpolated.method !== 'POST') {
            throw new Error('GRAPHQL_METHOD')
          }
          interpolated = {
            ...interpolated,
            body: buildGraphqlBody(interpolated.body, variables),
          }
        }

        const headersWithAuth = applyAuth(interpolated.auth, interpolated.headers)
        let headersObj = toHeadersObject(headersWithAuth)
        if (
          interpolated.bodyType === 'graphql'
          && !Object.keys(headersObj).some(key => key.toLowerCase() === 'accept')
        ) {
          headersObj.Accept
            = 'application/graphql-response+json, application/json;q=0.9'
        }

        const built = buildBody(
          interpolated.bodyType,
          interpolated.body,
          interpolated.formData,
        )
        if (built.body instanceof FormData) {
          const encoded = new Response(built.body)
          built.body = Buffer.from(await encoded.arrayBuffer())
          built.contentType = encoded.headers.get('content-type') ?? undefined
        }

        const hasContentType = Object.keys(headersObj).some(
          key => key.toLowerCase() === 'content-type',
        )
        if (!hasContentType && built.contentType) {
          headersObj['Content-Type'] = built.contentType
        }

        finalUrl = buildUrl(
          interpolated.url,
          interpolated.query,
          transport.encodeUrl,
        )
        const parsedUrl = new URL(finalUrl)
        if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
          throw new Error('HTTP_UNSUPPORTED_PROTOCOL')
        }

        if (interpolated.auth.type === 'awssigv4') {
          headersObj = signAwsSigV4({
            method: interpolated.method,
            url: finalUrl,
            headers: headersObj,
            body: built.body as Buffer | Uint8Array | string | undefined,
            config: interpolated.auth.awsSigV4,
          })
        }

        const response = await withHttpCookies(
          cookieJar.enabled(step.requestId) ? cookieJar : undefined,
          () =>
            requestWithRedirects(
              finalUrl,
              {
                method: interpolated.method,
                headers: headersObj,
                body: built.body as Dispatcher.DispatchOptions['body'],
                signal: controller.signal,
                headersTimeout: timeoutMs,
                bodyTimeout: timeoutMs,
                maxRedirections: transport.followRedirects
                  ? transport.maxRedirects
                  : 0,
                dispatcher: getDispatcher(
                  transport.protocolVersion,
                  transport.skipCertificateVerification,
                ),
              },
              transport,
            ),
        )

        const headerEntries = toHeaderEntries(response.headers)
        const contentType = getContentType(response.headers)
        const bodyKind = detectBodyKind(contentType)
        const capped = await readBodyCapped(
          response.body as unknown as NodeJS.ReadableStream,
          transport.maxResponseBytes,
        )
        const durationMs = Math.round(performance.now() - startedAtPerf)
        const text = bodyKind === 'binary' ? '' : capped.buffer.toString('utf-8')
        const graphql
          = interpolated.bodyType === 'graphql'
            ? graphqlResponseState(text, capped.truncated)
            : undefined

        const executeResult: HttpExecuteResult = {
          ...(graphql ? { graphql } : {}),
          status: response.statusCode,
          statusText: '',
          headers: headerEntries,
          body: text,
          bodyKind,
          durationMs,
          sizeBytes: capped.sizeBytes,
          truncated: capped.truncated,
        }

        const evaluated = evaluateHttpRuntime(
          step.runtime,
          executeResult,
          new Map(Object.entries(runVariables)),
        )
        const labeled = labelRuntimeResults(step, evaluated.results)
        if (!evaluated.limit) {
          applyRunVariables(runVariables, evaluated.values)
        }

        const failed
          = (graphql !== undefined && graphql !== 'success')
            || response.statusCode >= 400
            || [...labeled.assertions, ...labeled.extractions].some(check => !check.ok)

        steps.push({
          requestId: step.requestId,
          name: step.name,
          folderPath: step.folderPath,
          method: step.request.method,
          state: failed ? 'failed' : 'passed',
          status: response.statusCode,
          durationMs,
          ...(graphql ? { graphql } : {}),
          assertions: labeled.assertions,
          extractions: labeled.extractions,
        })

        if (failed && !options.continueOnFailure) {
          stopRemaining = true
        }
      }
      catch (error) {
        const durationMs = Math.round(performance.now() - startedAtPerf)
        const isAbort = error instanceof Error && error.name === 'AbortError'
        const rawMessage = formatHttpRequestError(error)
        const activeSecrets = stepSecrets.filter(Boolean)
        const safeError = isAbort
          ? `Timeout after ${timeoutMs}ms`
          : maskSecretValues(rawMessage, activeSecrets)

        const failedResult: HttpExecuteResult = {
          status: null,
          statusText: '',
          headers: [],
          body: '',
          bodyKind: 'text',
          durationMs,
          sizeBytes: 0,
          truncated: false,
          error: safeError || HTTP_SECRET_MASK,
        }

        const evaluated = evaluateHttpRuntime(
          step.runtime,
          failedResult,
          new Map(Object.entries(runVariables)),
        )
        const labeled = labelRuntimeResults(step, evaluated.results)
        if (!evaluated.limit) {
          applyRunVariables(runVariables, evaluated.values)
        }

        steps.push({
          requestId: step.requestId,
          name: step.name,
          folderPath: step.folderPath,
          method: step.request.method,
          state: 'failed',
          status: null,
          durationMs,
          error: safeError || HTTP_SECRET_MASK,
          assertions: labeled.assertions,
          extractions: labeled.extractions,
        })

        if (!options.continueOnFailure) {
          stopRemaining = true
        }
      }
      finally {
        if (timer !== undefined) {
          clearTimeout(timer)
        }
      }
    }
  }
  finally {
    for (const key of Object.keys(runVariables)) {
      delete runVariables[key]
    }
    await Promise.allSettled(
      [...dispatchers.values()].map(dispatcher => dispatcher.close()),
    )
  }

  const passed = steps.filter(step => step.state === 'passed').length
  const failed = steps.filter(step => step.state === 'failed').length
  const skipped = steps.filter(step => step.state === 'skipped').length
  const durationMs = Math.round(performance.now() - runStartedAt)

  return {
    version: 1,
    state: failed > 0 ? 'failed' : 'passed',
    collection: prepared.collection,
    environment: prepared.environmentName,
    durationMs,
    summary: {
      total: steps.length,
      passed,
      failed,
      skipped,
    },
    steps,
  }
}
