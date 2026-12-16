import type { GraphQLSchema, IntrospectionQuery } from 'graphql'
import { buildClientSchema, Kind, parse, validate } from 'graphql'
import { interpolateHttpVariables } from './httpVariables'

// Variables remain text in the vault so even an incomplete JSON draft survives reload.
export interface GraphqlDraft {
  query: string
  variables: string
  operationName: string
}

export function readGraphqlDraft(body: string | null): GraphqlDraft {
  if (!body)
    return { query: '', variables: '{}', operationName: '' }
  const value = JSON.parse(body)
  if (
    !value
    || typeof value.query !== 'string'
    || typeof value.variables !== 'string'
    || typeof value.operationName !== 'string'
  ) {
    throw new Error('GRAPHQL_DRAFT')
  }
  return value
}

export function graphqlOperations(query: string) {
  const document = parse(query, { maxTokens: 50000 })
  if (
    document.definitions.some(
      definition =>
        definition.kind !== Kind.OPERATION_DEFINITION
        && definition.kind !== Kind.FRAGMENT_DEFINITION,
    )
  ) {
    throw new Error('GRAPHQL_DOCUMENT')
  }
  const operations = document.definitions.filter(
    definition => definition.kind === Kind.OPERATION_DEFINITION,
  )
  if (!operations.length)
    throw new Error('GRAPHQL_OPERATION')
  const names = operations.map(operation => operation.name?.value ?? '')
  if (
    new Set(names).size !== names.length
      || (operations.length > 1 && names.includes(''))
  ) {
    throw new Error('GRAPHQL_OPERATION')
  }
  return operations
}

export function buildGraphqlBody(
  body: string | null,
  variables: Record<string, string> = {},
): string {
  const draft = readGraphqlDraft(body)
  const query = interpolateHttpVariables(draft.query, variables)
  const operationName = draft.operationName.trim()
  const operations = graphqlOperations(query)
  const operation = operationName
    ? operations.find(operation => operation.name?.value === operationName)
    : operations.length === 1
      ? operations[0]
      : undefined
  if (!operation)
    throw new Error('GRAPHQL_OPERATION')
  if (operation.operation === 'subscription')
    throw new Error('GRAPHQL_SUBSCRIPTION')
  let parsed: unknown
  try {
    parsed = JSON.parse(
      interpolateHttpVariables(draft.variables, variables) || '{}',
    )
  }
  catch {
    throw new Error('GRAPHQL_VARIABLES')
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
    throw new Error('GRAPHQL_VARIABLES')
  return JSON.stringify({
    query,
    variables: parsed,
    ...(operationName ? { operationName } : {}),
  })
}

export type GraphqlResponseState = 'success' | 'errors' | 'invalid'

export function graphqlResponseState(
  body: string,
  truncated = false,
): GraphqlResponseState {
  if (truncated)
    return 'invalid'
  try {
    const value = JSON.parse(body)
    if (!value || typeof value !== 'object' || Array.isArray(value))
      return 'invalid'
    if ('errors' in value) {
      if (
        !Array.isArray(value.errors)
        || !value.errors.length
        || value.errors.some(
          (error: unknown) =>
            !error
            || typeof error !== 'object'
            || !('message' in error)
            || typeof error.message !== 'string',
        )
      ) {
        return 'invalid'
      }
      return 'errors'
    }
    return 'data' in value
      && (value.data === null
        || (typeof value.data === 'object' && !Array.isArray(value.data)))
      ? 'success'
      : 'invalid'
  }
  catch {
    return 'invalid'
  }
}

export type GraphqlIntrospectionParseResult =
  | { ok: true, introspection: IntrospectionQuery }
  | { ok: false, error: string }

export function parseGraphqlIntrospectionResponse(
  body: string,
): GraphqlIntrospectionParseResult {
  let parsed: unknown
  try {
    parsed = JSON.parse(body)
  }
  catch {
    return { ok: false, error: 'GRAPHQL_INTROSPECTION_INVALID' }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
    return { ok: false, error: 'GRAPHQL_INTROSPECTION_INVALID' }

  const payload = parsed as { data?: unknown, errors?: unknown }
  const schemaData = payload.data
  if (
    schemaData
    && typeof schemaData === 'object'
    && !Array.isArray(schemaData)
    && '__schema' in schemaData
    && (schemaData as { __schema?: unknown }).__schema
    && typeof (schemaData as { __schema?: unknown }).__schema === 'object'
  ) {
    try {
      buildClientSchema(schemaData as IntrospectionQuery)
      return { ok: true, introspection: schemaData as IntrospectionQuery }
    }
    catch {
      return { ok: false, error: 'GRAPHQL_INTROSPECTION_INVALID' }
    }
  }

  if (Array.isArray(payload.errors)) {
    const first = payload.errors.find(
      (entry): entry is { message: string } =>
        Boolean(entry)
        && typeof entry === 'object'
        && 'message' in entry
        && typeof (entry as { message?: unknown }).message === 'string'
        && (entry as { message: string }).message.trim().length > 0,
    )
    if (first)
      return { ok: false, error: first.message }
  }

  return { ok: false, error: 'GRAPHQL_INTROSPECTION_INVALID' }
}

export function validateGraphqlQueryWithSchema(
  query: string,
  schema: GraphQLSchema,
): string[] {
  if (!query.trim())
    return []
  try {
    const document = parse(query, { maxTokens: 50000 })
    const errors = validate(schema, document)
    return Array.from(new Set(errors.map(error => error.message)))
  }
  catch (error) {
    return [error instanceof Error ? error.message : String(error)]
  }
}
