import type { CompletionResult } from '@codemirror/autocomplete'
import type { GraphQLSchema } from 'graphql'
import { CompletionContext } from '@codemirror/autocomplete'
import { EditorState } from '@codemirror/state'
import { buildSchema } from 'graphql'
import { describe, expect, it } from 'vitest'
import { createGraphqlCompletionSource } from '../cm-extensions/graphqlCompletion'

const schema = buildSchema(`
  enum Role {
    ADMIN
    MEMBER
  }

  input UserFilter {
    role: Role
    active: Boolean
    query: String
  }

  interface Node {
    id: ID!
  }

  type User implements Node {
    id: ID!
    name: String!
    role: Role!
    oldField: String @deprecated(reason: "Use name")
  }

  type Post implements Node {
    id: ID!
    title: String!
  }

  union SearchResult = User | Post

  type Query {
    user(id: ID!, filter: UserFilter, includeInactive: Boolean): User
    search(text: String!): [SearchResult!]!
    matrix(rows: [[UserFilter!]!]): [User!]!
  }

  type Mutation {
    updateUser(id: ID!, name: String!): User
  }
`)

function complete(docWithCursor: string, currentSchema: GraphQLSchema | null = schema): CompletionResult | null {
  const pos = docWithCursor.indexOf('|')
  if (pos === -1)
    throw new Error('Missing | cursor marker')
  const doc = docWithCursor.slice(0, pos) + docWithCursor.slice(pos + 1)
  const state = EditorState.create({ doc })
  const source = createGraphqlCompletionSource(() => currentSchema)
  return source(new CompletionContext(state, pos, true)) as CompletionResult | null
}

function labels(docWithCursor: string, currentSchema: GraphQLSchema | null = schema) {
  return complete(docWithCursor, currentSchema)?.options.map(option => option.label) ?? []
}

describe('createGraphqlCompletionSource', () => {
  it('returns null when schema is null or cursor is inside unclosed {{var}}', () => {
    expect(complete('query { | }', null)).toBeNull()
    expect(complete('query { user(id: "{{tok|") { id } }')).toBeNull()
  })

  it('completes root keywords at document root', () => {
    expect(labels('q|')).toEqual(['query', 'mutation', 'subscription', 'fragment'])
  })

  it('completes directives after @', () => {
    const result = labels('query { user(id: "1") { name @inc| } }')
    expect(result).toContain('@include')
    expect(result).toContain('@skip')
  })

  it('completes variable input types inside operation header', () => {
    const result = labels('query GetUser($filter: |) { user(id: "1") { id } }')
    expect(result).toContain('UserFilter')
    expect(result).toContain('Role')
    expect(result).toContain('String')
    expect(result).not.toContain('User')
  })

  it('completes selection set fields for Query, Mutation, aliases, and comments', () => {
    expect(labels('query { # comment\n | }')).toEqual(
      expect.arrayContaining(['user', 'search', '__typename', '__schema', '__type']),
    )
    expect(labels('mutation { | }')).toEqual(
      expect.arrayContaining(['updateUser', '__typename']),
    )
    const nested = labels('query { owner: user(id: "1") { | } }')
    expect(nested).toEqual(expect.arrayContaining(['id', 'name', 'role', 'oldField', '__typename']))
    const deprecatedOption = complete('query { user(id: "1") { old| } }')?.options.find(
      option => option.label === 'oldField',
    )
    expect(deprecatedOption?.detail).toContain('deprecated')
  })

  it('completes type conditions for inline fragments and named fragments', () => {
    expect(labels('query { search(text: "a") { ... on | } }')).toEqual(['User', 'Post'])
    const fragTypes = labels('fragment NodeFields on |')
    expect(fragTypes).toEqual(expect.arrayContaining(['User', 'Post', 'Node', 'SearchResult']))
  })

  it('completes field arguments, enum values, booleans, and input object fields', () => {
    const argResult = complete('query { user(|) { id } }')
    const idArg = argResult?.options.find(option => option.label === 'id')
    expect(idArg?.apply).toBe('id: ')
    expect(argResult?.options.map(o => o.label)).toEqual(['id', 'filter', 'includeInactive'])

    expect(labels('query { user(id: "1", includeInactive: |) { id } }')).toEqual([
      'true',
      'false',
    ])
    expect(labels('query { user(id: "1", filter: { | }) { id } }')).toEqual([
      'role',
      'active',
      'query',
    ])
    expect(labels('query { user(id: "1", filter: { role: | }) { id } }')).toEqual([
      'ADMIN',
      'MEMBER',
    ])
    expect(labels('query { user(id: "1", filter: { active: true | }) { id } }')).toEqual([
      'role',
      'active',
      'query',
    ])
  })

  it('completes directive arguments', () => {
    expect(labels('query { user(id: "1") { name @include(|) } }')).toEqual(['if'])
  })

  it('suppresses completions inside strings, block strings, and active comments', () => {
    expect(complete('query { user(id: "abc|')).toBeNull()
    expect(complete('query { user(id: """abc|')).toBeNull()
    expect(complete('query { # comment |')).toBeNull()
    expect(labels('query { # comment\n user(id: "1") { | } }')).toContain('name')
  })

  it('handles inline fragments without explicit type, finished varDefs types, and nested lists', () => {
    expect(
      labels('query { user(id: "1") { ... @include(if: true) { | } } }'),
    ).toEqual(expect.arrayContaining(['id', 'name', 'role', '__typename']))

    expect(complete('query GetUser($id: ID |) { user(id: $id) { id } }')).toBeNull()
    expect(labels('query GetUser($id: [I|]) { user(id: $id) { id } }')).toContain('ID')

    expect(
      labels('query { matrix(rows: [[{ | }]]) { id } }'),
    ).toEqual(['role', 'active', 'query'])
    expect(
      labels('query { matrix(rows: [[{ active: true }]] |) { id } }'),
    ).toEqual(['rows'])
  })
})
