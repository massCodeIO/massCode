import { buildSchema, getIntrospectionQuery, graphqlSync } from 'graphql'
import { describe, expect, it } from 'vitest'
import {
  buildGraphqlBody,
  graphqlOperations,
  graphqlResponseState,
  parseGraphqlIntrospectionResponse,
  readGraphqlDraft,
  validateGraphqlQueryWithSchema,
} from '../httpGraphql'

function body(query: string, variables = '{}', operationName = '') {
  return JSON.stringify({ query, variables, operationName })
}

describe('graphQL HTTP bodies', () => {
  it('encodes variables after interpolation and preserves document newlines', () => {
    const query = 'query User($id: ID!) {\n user(id: $id) { name }\n}'
    expect(
      JSON.parse(
        buildGraphqlBody(body(query, '{"id":"{{id}}"}'), { id: '42' }),
      ),
    ).toEqual({ query, variables: { id: '42' } })
  })
  it('supports mutation and explicit operation selection', () => {
    const query = 'query A { a } mutation B { b }'
    expect(() => buildGraphqlBody(body(query))).toThrow('GRAPHQL_OPERATION')
    expect(
      JSON.parse(buildGraphqlBody(body(query, '{}', 'B'))).operationName,
    ).toBe('B')
    expect(() => buildGraphqlBody(body(query, '{}', 'Missing'))).toThrow(
      'GRAPHQL_OPERATION',
    )
  })
  it.each(['[1]', 'null', '42', '"x"', '{bad'])(
    'rejects non-object or invalid variables %s',
    (variables) => {
      expect(() => buildGraphqlBody(body('{ a }', variables))).toThrow(
        'GRAPHQL_VARIABLES',
      )
    },
  )
  it('preserves incomplete variables in persisted drafts', () => {
    expect(readGraphqlDraft(body('{ a }', '{bad')).variables).toBe('{bad')
  })
  it.each([
    'query {',
    'query A { a } query A { b }',
    '{ a } query B { b }',
    'type User { name: String }',
    'fragment A on User { name }',
  ])('rejects invalid executable document %s', (query) => {
    expect(() => buildGraphqlBody(body(query))).toThrow()
  })
  it('rejects subscriptions but permits an explicitly selected query in the same document', () => {
    const query = 'subscription S { update } query Q { a }'
    expect(() => buildGraphqlBody(body(query, '{}', 'S'))).toThrow(
      'GRAPHQL_SUBSCRIPTION',
    )
    expect(() => buildGraphqlBody(body(query, '{}', 'Q'))).not.toThrow()
  })
  it('does not mistake comments, strings or fragments for operations', () => {
    expect(
      graphqlOperations(
        '# mutation Fake { x }\nquery A { a(s: "query B { x }") } fragment F on User { name }',
      ),
    ).toHaveLength(1)
  })
  it('keeps GraphQL outcome independent of HTTP status', () => {
    expect(graphqlResponseState('{"data":{"ok":1}}')).toBe('success')
    expect(
      graphqlResponseState(
        '{"data":{"ok":1},"errors":[{"message":"partial","path":["name"]}]}',
      ),
    ).toBe('errors')
    expect(graphqlResponseState('{"errors":[{"message":"denied"}]}')).toBe(
      'errors',
    )
  })
  it.each([
    '{}',
    '[]',
    'null',
    'oops',
    '{"errors":[]}',
    '{"data":1}',
    '{"errors":[1]}',
  ])('rejects invalid response %s', (value) => {
    expect(graphqlResponseState(value)).toBe('invalid')
  })
  it('never treats a truncated response as GraphQL success', () => {
    expect(graphqlResponseState('{"data":{}}', true)).toBe('invalid')
  })

  it('parses a valid GraphQL introspection payload', () => {
    const schema = buildSchema('type Query { hello(name: String): String }')
    const response = graphqlSync({
      schema,
      source: getIntrospectionQuery(),
    })
    const result = parseGraphqlIntrospectionResponse(JSON.stringify(response))
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.introspection.__schema.queryType.name).toBe('Query')
    }
  })

  it('extracts GraphQL error message or reports invalid introspection payload', () => {
    expect(
      parseGraphqlIntrospectionResponse(
        JSON.stringify({ errors: [{ message: 'Introspection is disabled' }] }),
      ),
    ).toEqual({ ok: false, error: 'Introspection is disabled' })

    expect(parseGraphqlIntrospectionResponse('not-json')).toEqual({
      ok: false,
      error: 'GRAPHQL_INTROSPECTION_INVALID',
    })
    expect(parseGraphqlIntrospectionResponse('{"data":{"__schema":{}}}')).toEqual({
      ok: false,
      error: 'GRAPHQL_INTROSPECTION_INVALID',
    })
  })

  it('validates queries against a GraphQL schema and deduplicates messages', () => {
    const schema = buildSchema(`
      type User { id: ID!, name: String! }
      type Query { user(id: ID!): User }
    `)
    expect(
      validateGraphqlQueryWithSchema(
        'query GetUser { user(id: "1") { id name } }',
        schema,
      ),
    ).toEqual([])
    const errors = validateGraphqlQueryWithSchema(
      'query Bad { user { unknownField unknownField } }',
      schema,
    )
    expect(errors.length).toBeGreaterThanOrEqual(2)
    expect(new Set(errors).size).toBe(errors.length)
    expect(errors.some(e => e.includes('unknownField'))).toBe(true)
  })
})
