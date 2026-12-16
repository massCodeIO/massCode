import type {
  HttpGraphqlIntrospectPayload,
  HttpGraphqlIntrospectResult,
} from '../../types/http'
import { Buffer } from 'node:buffer'
import { getIntrospectionQuery } from 'graphql'
import {
  applyHttpCollection,
  collectionVariables,
} from '../../../shared/httpCollection'
import { parseGraphqlIntrospectionResponse } from '../../../shared/httpGraphql'
import { resolveHttpTransport } from '../../../shared/httpTransport'
import { HTTP_SECRET_MASK } from '../../../shared/httpVariables'
import { useHttpStorage } from '../../storage'
import { getVaultPath } from '../../storage/providers/markdown/runtime/paths'
import { resolveHttpCollection } from '../collection'
import { getHttpCookieJar } from '../cookies/store'
import { withHttpCookies } from '../cookies/transport'
import { collectAwsSigV4Secrets, signAwsSigV4 } from './awsSigV4'
import {
  applyAuth,
  buildUrl,
  formatHttpRequestError,
  interpolateRequest,
  maskSecretValues,
  readBodyCapped,
  resolveEnvironment,
  toHeadersObject,
} from './execute'
import {
  collectOAuth2Secrets,
  resolveOAuth2TokenForExecution,
} from './oauth2'
import { getHttpSession, isHttpSessionCurrent } from './session'
import { getHttpDispatcher, requestWithRedirects } from './transport'

const EXTENDED_INTROSPECTION_ERROR_RE
  = /Cannot query field|Unknown argument|specifiedByURL|isRepeatable|inputValueDeprecation|includeDeprecated|__Schema\.description/i

function extractGraphqlErrors(body: string): string[] {
  try {
    const parsed = JSON.parse(body) as { errors?: unknown }
    if (Array.isArray(parsed?.errors)) {
      return parsed.errors
        .filter(
          (entry): entry is { message: string } =>
            Boolean(entry)
            && typeof entry === 'object'
            && 'message' in entry
            && typeof (entry as { message?: unknown }).message === 'string'
            && (entry as { message: string }).message.trim().length > 0,
        )
        .map(entry => entry.message)
    }
  }
  catch {
    /* Response body is not JSON; fall back to HTTP status. */
  }
  return []
}

function shouldFallbackToLegacyIntrospection(
  status: number,
  bodyText: string,
): boolean {
  if (status !== 200 && status !== 400)
    return false
  const messages = extractGraphqlErrors(bodyText)
  return messages.some(message => EXTENDED_INTROSPECTION_ERROR_RE.test(message))
}

function sanitizeErrorText(text: string, secretValues: string[]): string {
  if (!text)
    return text
  return maskSecretValues(text, secretValues)
}

export async function introspectGraphqlSchema(
  payload: HttpGraphqlIntrospectPayload,
  signal?: AbortSignal,
): Promise<HttpGraphqlIntrospectResult> {
  const startedAtPerf = performance.now()
  const elapsed = () => Math.max(0, Math.round(performance.now() - startedAtPerf))
  const storage = useHttpStorage()
  const vaultPath = getVaultPath()

  if (storage.environments.getActiveEnvironmentId() !== payload.environmentId) {
    return { ok: false, durationMs: elapsed(), error: 'HTTP_CONTEXT_CHANGED' }
  }

  const saved
    = payload.requestId === null
      ? null
      : storage.requests.getRequestById(payload.requestId)
  if (
    payload.requestId !== null
    && (!saved || saved.pendingCloudDownload || saved.runtimeState !== 'ready')
  ) {
    return {
      ok: false,
      durationMs: elapsed(),
      error: 'HTTP_RUNTIME_UNAVAILABLE',
    }
  }

  let secretValues: string[] = []
  let timeoutMs = 30_000
  let timedOut = false
  let contextChanged = false
  let timer: ReturnType<typeof setTimeout> | undefined
  let contextTimer: ReturnType<typeof setInterval> | undefined

  const controller = new AbortController()
  const abort = () => controller.abort()
  signal?.addEventListener('abort', abort, { once: true })
  if (signal?.aborted)
    abort()

  try {
    const collection = resolveHttpCollection(saved?.folderId)
    const config = collection?.config
    const effectiveRequest = applyHttpCollection(payload.request, config)
    const session = getHttpSession(vaultPath, payload.environmentId)
    const sessionSecrets = Object.values(session.variables).filter(Boolean)
    const environment = resolveEnvironment(payload.environmentId)
    const variables = {
      ...collectionVariables(config),
      ...environment.variables,
      ...session.variables,
    }
    secretValues = [...environment.secretValues, ...sessionSecrets]

    let interpolated = interpolateRequest(effectiveRequest, variables)
    secretValues.push(
      ...[
        interpolated.auth.token ?? '',
        interpolated.auth.password ?? '',
        interpolated.auth.value ?? '',
        ...collectOAuth2Secrets(interpolated.auth.oauth2),
        ...collectAwsSigV4Secrets(interpolated.auth.awsSigV4),
      ].filter(Boolean),
    )
    if (
      interpolated.auth.type === 'basic'
      && interpolated.auth.username !== undefined
    ) {
      secretValues.push(
        Buffer.from(
          `${interpolated.auth.username}:${interpolated.auth.password ?? ''}`,
        ).toString('base64'),
      )
    }

    const requestTransport
      = payload.requestTransport ?? saved?.runtime?.transport
    const transport = resolveHttpTransport(
      {
        timeoutMs: payload.timeoutMs,
        skipCertificateVerification: payload.skipCertificateVerification,
        ...payload.transport,
      },
      requestTransport,
      true,
    )
    timeoutMs = transport.timeoutMs

    const isContextCurrent = () =>
      getVaultPath() === vaultPath
      && storage.environments.getActiveEnvironmentId() === payload.environmentId
      && isHttpSessionCurrent(session.generation)

    if (timeoutMs > 0) {
      timer = setTimeout(() => {
        timedOut = true
        controller.abort()
      }, timeoutMs)
    }
    contextTimer = setInterval(() => {
      if (!isContextCurrent()) {
        contextChanged = true
        controller.abort()
      }
    }, 100)

    if (interpolated.auth.type === 'oauth2') {
      const token = await resolveOAuth2TokenForExecution({
        oauth2: interpolated.auth.oauth2,
        vaultPath,
        environmentId: payload.environmentId,
        sessionGeneration: session.generation,
        isRun: false,
        variables,
        transport,
        signal: controller.signal,
        secretsToMask: secretValues,
        onToken: (tokenVar, value) => {
          variables[tokenVar] = value
          if (value)
            secretValues.push(value)
        },
      })
      interpolated = {
        ...interpolated,
        auth: {
          ...interpolated.auth,
          token,
        },
      }
    }

    const headersWithAuth = applyAuth(interpolated.auth, interpolated.headers)
    const headersObj = toHeadersObject(headersWithAuth)
    if (
      !Object.keys(headersObj).some(
        key => key.toLowerCase() === 'content-type',
      )
    ) {
      headersObj['Content-Type'] = 'application/json'
    }
    if (!Object.keys(headersObj).some(key => key.toLowerCase() === 'accept')) {
      headersObj.Accept
        = 'application/graphql-response+json, application/json;q=0.9'
    }

    const finalUrl = buildUrl(
      interpolated.url,
      interpolated.query,
      transport.encodeUrl,
    )
    const cookieJar = getHttpCookieJar()

    const sendIntrospection = async (queryString: string) => {
      const bodyPayload = JSON.stringify({ query: queryString })
      const requestHeaders
        = interpolated.auth.type === 'awssigv4'
          ? signAwsSigV4({
              method: 'POST',
              url: finalUrl,
              headers: headersObj,
              body: bodyPayload,
              config: interpolated.auth.awsSigV4,
            })
          : headersObj
      const response = await withHttpCookies(
        cookieJar.enabled(payload.requestId) ? cookieJar : undefined,
        () =>
          requestWithRedirects(
            finalUrl,
            {
              method: 'POST',
              headers: requestHeaders,
              body: bodyPayload,
              signal: controller.signal,
              headersTimeout: timeoutMs,
              bodyTimeout: timeoutMs,
              maxRedirections: transport.followRedirects
                ? transport.maxRedirects
                : 0,
              dispatcher: getHttpDispatcher(transport),
            },
            transport,
          ),
      )

      const { buffer, truncated } = await readBodyCapped(
        response.body,
        transport.maxResponseBytes,
      )
      return {
        status: response.statusCode,
        truncated,
        bodyText: buffer.toString('utf-8'),
      }
    }

    const extendedQuery = getIntrospectionQuery({
      descriptions: true,
      specifiedByUrl: true,
      directiveIsRepeatable: true,
      schemaDescription: true,
      inputValueDeprecation: true,
    })

    let attempt = await sendIntrospection(extendedQuery)
    if (
      !attempt.truncated
      && shouldFallbackToLegacyIntrospection(attempt.status, attempt.bodyText)
    ) {
      const parsedExtended = parseGraphqlIntrospectionResponse(attempt.bodyText)
      if (!parsedExtended.ok) {
        const legacyQuery = getIntrospectionQuery({
          descriptions: true,
          specifiedByUrl: false,
          directiveIsRepeatable: false,
          schemaDescription: false,
          inputValueDeprecation: false,
        })
        attempt = await sendIntrospection(legacyQuery)
      }
    }

    const durationMs = elapsed()
    if (attempt.truncated) {
      return {
        ok: false,
        status: attempt.status,
        durationMs,
        error: 'GRAPHQL_INTROSPECTION_TRUNCATED',
      }
    }

    if (attempt.status < 200 || attempt.status >= 300) {
      const graphqlError = extractGraphqlErrors(attempt.bodyText)[0]
      return {
        ok: false,
        status: attempt.status,
        durationMs,
        error: sanitizeErrorText(
          graphqlError ?? `HTTP ${attempt.status}`,
          secretValues,
        ),
      }
    }

    const parsed = parseGraphqlIntrospectionResponse(attempt.bodyText)
    if (!parsed.ok) {
      return {
        ok: false,
        status: attempt.status,
        durationMs,
        error: sanitizeErrorText(parsed.error, secretValues),
      }
    }

    return {
      ok: true,
      status: attempt.status,
      durationMs,
      introspection: parsed.introspection,
    }
  }
  catch (error) {
    const durationMs = elapsed()
    if (contextChanged) {
      return { ok: false, durationMs, error: 'HTTP_CONTEXT_CHANGED' }
    }
    if (signal?.aborted) {
      return { ok: false, durationMs, error: 'GRAPHQL_INTROSPECTION_CANCELLED' }
    }
    const isAbort
      = timedOut || (error instanceof DOMException && error.name === 'AbortError')
    const rawMessage = isAbort
      ? `Timeout after ${timeoutMs}ms`
      : formatHttpRequestError(error)
    const message
      = rawMessage === HTTP_SECRET_MASK ? rawMessage : sanitizeErrorText(rawMessage, secretValues)
    return {
      ok: false,
      durationMs,
      error: message,
    }
  }
  finally {
    clearTimeout(timer)
    clearInterval(contextTimer)
    signal?.removeEventListener('abort', abort)
  }
}
