import type { ComponentOptions } from 'vue'
import { buildSchema } from 'graphql'
import { describe, expect, it, vi } from 'vitest'
import {
  computed,
  createRenderer,
  defineComponent,
  nextTick,
  ref,
  ssrContextKey,
  watch,
} from 'vue'
import {
  getRootOperationTypes,
  getSchemaTypeDetail,
  getUserSchemaTypes,
  searchSchemaTypes,
} from '../graphqlSchema'

Object.assign(globalThis, { computed, ref, watch })

const copySpy = vi.fn(async (_value: string, _options?: { silent?: boolean }) => true)
const sonnerSpy = vi.fn()

vi.mock('@/electron', () => ({
  i18n: { t: (key: string) => key },
}))
vi.mock('@/composables', () => ({
  useCopyToClipboard: () => copySpy,
  useSonner: () => ({ sonner: sonnerSpy }),
}))
vi.mock('@/composables/useDateFormat', () => ({
  useDateFormat: () => ({ formatTime: () => '12:00:00' }),
}))

const schema = buildSchema(`
  "User role"
  enum Role {
    ADMIN
    MEMBER
  }

  input UserFilter {
    role: Role
  }

  interface Node {
    id: ID!
  }

  type User implements Node {
    id: ID!
    "Display name"
    name: String!
    oldField: String @deprecated(reason: "Legacy")
  }

  type Post implements Node {
    id: ID!
    title: String!
  }

  union SearchResult = User | Post

  type Query {
    "Fetch single user"
    user(
      "Unique user ID"
      id: ID = "guest",
      filter: UserFilter
    ): User
    search(q: String!): [SearchResult!]!
  }

  type Mutation {
    deleteUser(id: ID!): Boolean!
  }
`)

describe('graphqlSchema helpers', () => {
  it('summarizes root operations and excludes introspection __ types from user types', () => {
    const roots = getRootOperationTypes(schema)
    expect(roots.map(r => r.role)).toEqual(['Query', 'Mutation'])
    expect(roots[0].summary.fieldCount).toBe(2)

    const userTypes = getUserSchemaTypes(schema)
    expect(userTypes.some(t => t.name.startsWith('__'))).toBe(false)
    expect(userTypes.map(t => t.name)).toContain('User')
  })

  it('searches across type names, descriptions, and fields', () => {
    const byField = searchSchemaTypes(schema, 'oldField')
    expect(byField).toHaveLength(1)
    expect(byField[0].type.name).toBe('User')
    expect(byField[0].matchingFields).toEqual(['oldField'])

    const byEnum = searchSchemaTypes(schema, 'ADMIN')
    expect(byEnum[0].type.name).toBe('Role')
    expect(byEnum[0].matchingFields).toEqual(['ADMIN'])
  })

  it('extracts full details for Object, Input, Enum, Interface, and Union', () => {
    const queryDetail = getSchemaTypeDetail(schema, 'Query')
    expect(queryDetail?.kind).toBe('Object')
    expect(queryDetail?.fields?.[0].args.map(a => a.name)).toEqual(['id', 'filter'])
    expect(queryDetail?.fields?.[0].args[0].defaultValue).toBe('"guest"')
    expect(queryDetail?.fields?.[0].args[0].description).toBe('Unique user ID')

    const userDetail = getSchemaTypeDetail(schema, 'User')
    expect(userDetail?.interfaces).toEqual(['Node'])
    expect(
      userDetail?.fields?.find(f => f.name === 'oldField')?.deprecationReason,
    ).toBe('Legacy')

    const unionDetail = getSchemaTypeDetail(schema, 'SearchResult')
    expect(unionDetail?.possibleTypes).toEqual(['User', 'Post'])

    const roleDetail = getSchemaTypeDetail(schema, 'Role')
    expect(roleDetail?.enumValues?.map(v => v.name)).toEqual(['ADMIN', 'MEMBER'])
  })
})

describe('graphqlSchemaExplorer component', () => {
  it('navigates type history stack and copies SDL', async () => {
    copySpy.mockClear()
    sonnerSpy.mockClear()

    const component = (await import('../GraphqlSchemaExplorer.vue'))
      .default as ComponentOptions
    const renderer = createRenderer({
      patchProp() {},
      insert() {},
      remove() {},
      createElement: () => ({}),
      createText: () => ({}),
      createComment: () => ({}),
      setText() {},
      setElementText() {},
      parentNode: () => null,
      nextSibling: () => null,
    })

    let state: any
    const app = renderer.createApp(
      defineComponent({
        ...component,
        setup(props, context) {
          state = component.setup!(props, context)
          return () => null
        },
      }),
      { schema, fetchedAt: 1700000000000 },
    )
    app.provide(ssrContextKey, {})
    app.mount({})
    try {
      await nextTick()
      expect(state.refreshTooltip.value).toContain('spaces.http.graphql.updatedAt')
      expect(state.selectedTypeName.value).toBeNull()
      state.openType('Query')
      state.openType('User')
      expect(state.selectedTypeName.value).toBe('User')
      expect(state.activeType.value?.name).toBe('User')

      state.goBack()
      expect(state.selectedTypeName.value).toBe('Query')

      state.goHome()
      expect(state.selectedTypeName.value).toBeNull()

      await state.copySdl()
      expect(copySpy).toHaveBeenCalledTimes(1)
      expect(copySpy.mock.calls[0][0]).toContain('type Query')
      expect(sonnerSpy).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'success' }),
      )
    }
    finally {
      app.unmount()
    }
  })

  it('paginates large schemas in chunks of 100 types', async () => {
    const typeDefs = Array.from({ length: 120 }, (_, i) => `type Item${i} { id: ID }`).join('\n')
    const largeSchema = buildSchema(`${typeDefs}\ntype Query { ping: String }`)
    const component = (await import('../GraphqlSchemaExplorer.vue'))
      .default as ComponentOptions
    const renderer = createRenderer({
      patchProp() {},
      insert() {},
      remove() {},
      createElement: () => ({}),
      createText: () => ({}),
      createComment: () => ({}),
      setText() {},
      setElementText() {},
      parentNode: () => null,
      nextSibling: () => null,
    })

    let state: any
    const app = renderer.createApp(
      defineComponent({
        ...component,
        setup(props, context) {
          state = component.setup!(props, context)
          return () => null
        },
      }),
      { schema: largeSchema },
    )
    app.provide(ssrContextKey, {})
    app.mount({})
    try {
      await nextTick()
      expect(state.visibleResults.value).toHaveLength(100)
      expect(state.remainingCount.value).toBeGreaterThan(20)
      state.showMore()
      expect(state.visibleResults.value.length).toBeGreaterThan(100)
      expect(state.remainingCount.value).toBe(0)
    }
    finally {
      app.unmount()
    }
  })
})
