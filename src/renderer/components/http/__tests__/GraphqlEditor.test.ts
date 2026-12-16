import type { GraphQLSchema } from 'graphql'
import type { ComponentOptions } from 'vue'
import { buildSchema } from 'graphql'
import { describe, expect, it, vi } from 'vitest'
import {
  computed,
  createRenderer,
  defineComponent,
  h,
  nextTick,
  ref,
  shallowRef,
  ssrContextKey,
} from 'vue'

Object.assign(globalThis, { computed, ref, shallowRef })

const testSchema = buildSchema(`
  type User { id: ID!, name: String! }
  type Query { user(id: ID!): User }
`)

const stateMocks = {
  currentEntry: shallowRef<{ fetchedAt: number, typesCount: number } | null>(null),
  currentSchema: shallowRef<GraphQLSchema | null>(testSchema),
  canFetchSchema: ref(true),
  isFetching: ref(false),
  introspectionError: ref<string | null>(null),
  explorerOpen: ref(false),
  fetchSchema: vi.fn(),
  dismissError: vi.fn(),
  clearSchema: vi.fn(),
}

vi.mock('@/electron', () => ({
  i18n: { t: (key: string) => key },
}))
vi.mock('@/components/ui/shadcn/button', () => ({ Button: {} }))
vi.mock('@/components/ui/shadcn/select', () => ({}))
vi.mock('@/composables', () => ({
  useHttpSettings: () => ({ settings: { wrapLines: true } }),
  useHttpGraphqlSchema: () => stateMocks,
}))

describe('graphqlEditor component', () => {
  it('computes syntax error, schema warning, deferred info, and delegates dismissError', async () => {
    stateMocks.currentSchema.value = testSchema
    stateMocks.introspectionError.value = 'Network failure'
    stateMocks.dismissError.mockClear()

    const component = (await import('../GraphqlEditor.vue'))
      .default as ComponentOptions
    const draftBody = ref(
      JSON.stringify({
        query: 'query GetUser { user(id: "1") { missingField } }',
        variables: '{}',
        operationName: '',
      }),
    )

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
    const Child = defineComponent({
      ...component,
      setup(props, context) {
        state = component.setup!(props, context)
        return () => null
      },
    })
    const app = renderer.createApp(
      defineComponent({
        setup() {
          return () =>
            h(Child, {
              'modelValue': draftBody.value,
              'onUpdate:modelValue': (value: string) => {
                draftBody.value = value
              },
            })
        },
      }),
    )
    app.provide(ssrContextKey, {})
    app.mount({})
    try {
      await nextTick()
      // Schema validation produces non-blocking warning.
      expect(state.validation.value?.variant).toBe('warning')
      expect(state.validation.value?.message).toContain('missingField')

      // Valid query clears validation alert.
      state.query.value = 'query GetUser { user(id: "1") { id } }'
      await nextTick()
      expect(state.validation.value).toBeNull()

      // Interpolated variable defers validation to main with info alert.
      state.query.value = 'query GetUser { user(id: "{{id}}") { id } }'
      await nextTick()
      expect(state.validation.value).toEqual({
        message: 'spaces.http.graphql.validationOnSend',
        variant: 'info',
      })

      // Syntax error produces error alert.
      state.query.value = 'query {'
      await nextTick()
      expect(state.validation.value?.variant).toBe('error')

      // Error alert can be dismissed independently.
      expect(state.introspectionError.value).toBe('Network failure')
      state.dismissError()
      expect(stateMocks.dismissError).toHaveBeenCalledTimes(1)
    }
    finally {
      app.unmount()
    }
  })
})
