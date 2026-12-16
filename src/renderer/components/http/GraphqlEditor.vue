<script setup lang="ts">
import { Button } from '@/components/ui/shadcn/button'
import * as Select from '@/components/ui/shadcn/select'
import {
  useHttpGraphqlSchema,
  useHttpSettings,
} from '@/composables'
import { i18n } from '@/electron'
import { BookOpen, RefreshCw, X } from 'lucide-vue-next'
import {
  buildGraphqlBody,
  graphqlOperations,
  readGraphqlDraft,
  validateGraphqlQueryWithSchema,
} from '~/shared/httpGraphql'
import { createGraphqlCompletionSource } from './cm-extensions/graphqlCompletion'

const model = defineModel<string | null>({ required: true })
const { settings } = useHttpSettings()
const {
  currentEntry,
  currentSchema,
  canFetchSchema,
  isFetching,
  introspectionError,
  explorerOpen,
  fetchSchema,
  dismissError,
  clearSchema,
} = useHttpGraphqlSchema()

const graphqlCompletionSources = [
  createGraphqlCompletionSource(() => currentSchema.value),
]

const draft = computed(() => {
  try {
    return readGraphqlDraft(model.value)
  }
  catch {
    return { query: model.value ?? '', variables: '{}', operationName: '' }
  }
})
function field(key: 'query' | 'variables' | 'operationName') {
  return computed({
    get: () => draft.value[key],
    set: (value: string) => {
      model.value = JSON.stringify({ ...draft.value, [key]: value })
    },
  })
}
const query = field('query')
const variables = field('variables')
const operationName = field('operationName')
const operations = computed(() => {
  try {
    return graphqlOperations(query.value).flatMap(operation =>
      operation.name ? [operation.name.value] : [],
    )
  }
  catch {
    return []
  }
})
const deferredValidation = computed(
  () => query.value.includes('{{') || variables.value.includes('{{'),
)
const validation = computed<{
  message: string
  variant: 'info' | 'warning' | 'error'
} | null>(() => {
  if (!query.value.trim())
    return null
  try {
    // Interpolated values are validated again by main after environment/session/scripts resolution.
    if (deferredValidation.value) {
      return {
        message: i18n.t('spaces.http.graphql.validationOnSend'),
        variant: 'info',
      }
    }
    buildGraphqlBody(JSON.stringify(draft.value))
    if (currentSchema.value) {
      const schemaErrors = validateGraphqlQueryWithSchema(
        query.value,
        currentSchema.value,
      )
      if (schemaErrors.length) {
        return {
          message: schemaErrors.join('\n'),
          variant: 'warning',
        }
      }
    }
    return null
  }
  catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return {
      message: message.startsWith('GRAPHQL_')
        ? i18n.t(`spaces.http.graphql.errors.${message}`)
        : message,
      variant: 'error',
    }
  }
})
</script>

<template>
  <div class="flex min-h-0 flex-1 gap-3 overflow-hidden">
    <div
      class="scrollbar -mx-1 flex min-h-0 flex-1 flex-col gap-2 overflow-auto p-1"
    >
      <div class="flex shrink-0 items-center justify-between gap-2">
        <UiText variant="caption">
          {{ i18n.t("spaces.http.graphql.query") }}
        </UiText>
        <div class="flex items-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            class="h-6 gap-1 px-2 text-xs"
            :disabled="isFetching || !canFetchSchema"
            @click="fetchSchema"
          >
            <RefreshCw
              class="size-3"
              :class="isFetching && 'animate-spin'"
            />
            {{
              i18n.t(
                isFetching
                  ? 'spaces.http.graphql.fetchingSchema'
                  : currentSchema
                    ? 'spaces.http.graphql.refreshSchema'
                    : 'spaces.http.graphql.fetchSchema',
              )
            }}
          </Button>
          <Button
            v-if="currentSchema"
            variant="ghost"
            size="sm"
            class="h-6 gap-1 px-2 text-xs"
            :class="explorerOpen ? 'bg-accent text-accent-foreground' : ''"
            :aria-pressed="explorerOpen"
            @click="explorerOpen = !explorerOpen"
          >
            <BookOpen class="size-3" />
            {{ i18n.t("spaces.http.graphql.schema") }}
          </Button>
          <UiHelpButton :label="i18n.t('spaces.http.graphql.helpTitle')">
            <UiText
              as="p"
              variant="xs"
              muted
            >
              {{ i18n.t("spaces.http.graphql.schemaLimit") }}
            </UiText>
          </UiHelpButton>
        </div>
      </div>
      <UiAlert
        v-if="introspectionError"
        variant="error"
      >
        <div class="flex items-start justify-between gap-2">
          <span class="min-w-0 flex-1">{{ introspectionError }}</span>
          <button
            type="button"
            :aria-label="i18n.t('action.close')"
            class="text-muted-foreground hover:text-foreground shrink-0 rounded p-0.5"
            @click="dismissError"
          >
            <X class="size-3.5" />
          </button>
        </div>
      </UiAlert>
      <HttpBodyEditor
        v-model="query"
        language="graphql"
        :wrap-lines="settings.wrapLines"
        :completion-sources="graphqlCompletionSources"
      />
      <div class="flex items-center gap-2">
        <UiText variant="caption">
          {{ i18n.t("spaces.http.graphql.operation") }}
        </UiText>
        <Select.Select
          v-model="operationName"
          :disabled="operations.length === 0"
        >
          <Select.SelectTrigger class="w-56">
            <Select.SelectValue
              :placeholder="
                i18n.t(
                  operations.length
                    ? 'spaces.http.graphql.chooseOperation'
                    : 'spaces.http.graphql.noNamedOperations',
                )
              "
            />
          </Select.SelectTrigger>
          <Select.SelectContent>
            <Select.SelectItem
              v-for="operation in operations"
              :key="operation"
              :value="operation"
            >
              {{ operation }}
            </Select.SelectItem>
          </Select.SelectContent>
        </Select.Select>
        <Button
          v-if="operationName"
          variant="ghost"
          size="sm"
          @click="operationName = ''"
        >
          {{ i18n.t("spaces.http.graphql.clearOperation") }}
        </Button>
      </div>
      <UiText variant="caption">
        {{ i18n.t("spaces.http.graphql.variables") }}
      </UiText>
      <HttpBodyEditor
        v-model="variables"
        language="json"
        :wrap-lines="settings.wrapLines"
      />
      <UiAlert
        v-if="validation"
        :variant="validation.variant"
        class="whitespace-pre-line"
      >
        {{ validation.message }}
      </UiAlert>
    </div>
    <HttpGraphqlSchemaExplorer
      v-if="explorerOpen && currentSchema"
      :schema="currentSchema"
      :fetched-at="currentEntry?.fetchedAt"
      :types-count="currentEntry?.typesCount"
      :is-fetching="isFetching"
      @close="explorerOpen = false"
      @refresh="fetchSchema"
      @clear="clearSchema"
    />
  </div>
</template>
