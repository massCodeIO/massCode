<script setup lang="ts">
import type { GraphQLSchema } from 'graphql'
import { Button } from '@/components/ui/shadcn/button'
import { useCopyToClipboard, useSonner } from '@/composables'
import { useDateFormat } from '@/composables/useDateFormat'
import { i18n } from '@/electron'
import { printSchema } from 'graphql'
import {
  ArrowLeft,
  Copy,
  Home,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-vue-next'
import {
  getRootOperationTypes,
  getSchemaTypeDetail,
  getUserSchemaTypes,
  searchSchemaTypes,
} from './graphqlSchema'

interface Props {
  schema: GraphQLSchema
  fetchedAt?: number
  typesCount?: number
  isFetching?: boolean
}

const props = defineProps<Props>()
const emit = defineEmits<{
  close: []
  refresh: []
  clear: []
}>()

const VISIBLE_TYPES_STEP = 100

const copy = useCopyToClipboard()
const { formatTime } = useDateFormat()
const { sonner } = useSonner()

const searchQuery = ref('')
const visibleLimit = ref(VISIBLE_TYPES_STEP)
const history = ref<string[]>([])
const selectedTypeName = computed(
  () => history.value[history.value.length - 1] ?? null,
)

watch(
  () => props.schema,
  () => {
    visibleLimit.value = VISIBLE_TYPES_STEP
    if (
      selectedTypeName.value
      && !props.schema.getType(selectedTypeName.value)
    ) {
      history.value = []
    }
  },
)

watch(searchQuery, () => {
  visibleLimit.value = VISIBLE_TYPES_STEP
})

const rootOperations = computed(() => getRootOperationTypes(props.schema))
const searchResults = computed(() =>
  searchSchemaTypes(props.schema, searchQuery.value),
)
const visibleResults = computed(() =>
  searchResults.value.slice(0, visibleLimit.value),
)
const remainingCount = computed(() =>
  Math.max(0, searchResults.value.length - visibleResults.value.length),
)
const activeType = computed(() =>
  selectedTypeName.value
    ? getSchemaTypeDetail(props.schema, selectedTypeName.value)
    : null,
)
const displayTypesCount = computed(
  () => props.typesCount ?? getUserSchemaTypes(props.schema).length,
)
const refreshTooltip = computed(() => {
  const base = i18n.t('spaces.http.graphql.refreshSchema')
  if (!props.fetchedAt)
    return base
  return `${base} (${i18n.t('spaces.http.graphql.updatedAt', { time: formatTime(props.fetchedAt) })})`
})

function openType(typeName: string) {
  if (!props.schema.getType(typeName))
    return
  if (selectedTypeName.value === typeName)
    return
  history.value = [...history.value, typeName]
}

function goBack() {
  if (!history.value.length)
    return
  history.value = history.value.slice(0, -1)
}

function goHome() {
  history.value = []
}

function showMore() {
  visibleLimit.value += VISIBLE_TYPES_STEP
}

async function copySdl() {
  const ok = await copy(printSchema(props.schema), { silent: true })
  if (ok) {
    sonner({
      id: 'graphql-sdl-copied',
      message: i18n.t('spaces.http.graphql.sdlCopied'),
      type: 'success',
    })
  }
}
</script>

<template>
  <aside
    class="border-border flex h-full w-72 shrink-0 flex-col gap-2 border-l pl-3"
  >
    <div class="flex shrink-0 items-center justify-between gap-1">
      <div class="flex min-w-0 items-center gap-1.5">
        <UiText
          variant="caption"
          class="font-medium"
        >
          {{ i18n.t("spaces.http.graphql.schema") }}
        </UiText>
        <UiText
          variant="xs"
          mono
          muted
        >
          {{
            i18n.t("spaces.http.graphql.typesCount", {
              count: displayTypesCount,
            })
          }}
        </UiText>
      </div>
      <div class="flex items-center gap-0.5">
        <UiActionButton
          :aria-label="i18n.t('spaces.http.graphql.copySdl')"
          :tooltip="i18n.t('spaces.http.graphql.copySdl')"
          @click="copySdl"
        >
          <Copy class="size-3.5" />
        </UiActionButton>
        <UiActionButton
          :aria-label="i18n.t('spaces.http.graphql.refreshSchema')"
          :tooltip="refreshTooltip"
          :disabled="isFetching"
          @click="emit('refresh')"
        >
          <RefreshCw
            class="size-3.5"
            :class="isFetching && 'animate-spin'"
          />
        </UiActionButton>
        <UiActionButton
          :aria-label="i18n.t('spaces.http.graphql.clearSchema')"
          :tooltip="i18n.t('spaces.http.graphql.clearSchema')"
          @click="emit('clear')"
        >
          <Trash2 class="size-3.5" />
        </UiActionButton>
        <UiActionButton
          :aria-label="i18n.t('action.close')"
          :tooltip="i18n.t('action.close')"
          @click="emit('close')"
        >
          <X class="size-3.5" />
        </UiActionButton>
      </div>
    </div>

    <div
      v-if="activeType"
      class="flex shrink-0 items-center gap-1"
    >
      <UiActionButton
        :aria-label="i18n.t('spaces.http.graphql.back')"
        :tooltip="i18n.t('spaces.http.graphql.back')"
        @click="goBack"
      >
        <ArrowLeft class="size-3.5" />
      </UiActionButton>
      <UiActionButton
        :aria-label="i18n.t('spaces.http.graphql.schema')"
        :tooltip="i18n.t('spaces.http.graphql.schema')"
        @click="goHome"
      >
        <Home class="size-3.5" />
      </UiActionButton>
      <UiText
        variant="sm"
        mono
        class="truncate font-medium"
      >
        {{ activeType.name }}
      </UiText>
      <span
        class="bg-muted text-muted-foreground ml-auto shrink-0 rounded px-1.5 py-0.5 text-[10px]"
      >
        {{ activeType.kind }}
      </span>
    </div>

    <div
      v-else
      class="relative shrink-0"
    >
      <Search
        class="text-muted-foreground pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2"
      />
      <UiInput
        v-model="searchQuery"
        class="h-7 pr-6 pl-7 text-xs"
        :placeholder="i18n.t('spaces.http.graphql.searchSchema')"
      />
      <button
        v-if="searchQuery"
        type="button"
        :aria-label="i18n.t('action.clearSearch')"
        class="text-muted-foreground hover:text-foreground absolute top-1/2 right-1.5 -translate-y-1/2 rounded p-0.5"
        @click="searchQuery = ''"
      >
        <X class="size-3" />
      </button>
    </div>

    <div class="scrollbar min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">
      <HttpGraphqlSchemaTypeDetail
        v-if="activeType"
        :type="activeType"
        @select-type="openType"
      />

      <template v-else>
        <div
          v-if="!searchQuery.trim() && rootOperations.length"
          class="space-y-1"
        >
          <UiText
            variant="xs"
            muted
            uppercase
          >
            {{ i18n.t("spaces.http.graphql.rootOperations") }}
          </UiText>
          <button
            v-for="root in rootOperations"
            :key="root.role"
            type="button"
            class="hover:bg-accent flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-xs"
            @click="openType(root.summary.name)"
          >
            <span class="font-mono font-medium">{{ root.summary.name }}</span>
            <span class="text-muted-foreground text-[11px]">
              {{ root.role }}
              <template v-if="root.summary.fieldCount !== undefined">
                · {{ root.summary.fieldCount }}
              </template>
            </span>
          </button>
        </div>

        <div class="space-y-1">
          <UiText
            variant="xs"
            muted
            uppercase
          >
            {{ i18n.t("spaces.http.graphql.allTypes") }}
          </UiText>
          <UiText
            v-if="!searchResults.length"
            as="p"
            variant="xs"
            muted
          >
            {{ i18n.t("spaces.http.graphql.noTypes") }}
          </UiText>
          <button
            v-for="item in visibleResults"
            :key="item.type.name"
            type="button"
            class="hover:bg-accent flex w-full flex-col gap-0.5 rounded-md px-2 py-1.5 text-left text-xs"
            @click="openType(item.type.name)"
          >
            <div class="flex w-full items-center justify-between gap-2">
              <span class="truncate font-mono">{{ item.type.name }}</span>
              <span
                class="bg-muted text-muted-foreground shrink-0 rounded px-1 text-[10px]"
              >
                {{ item.type.kind }}
              </span>
            </div>
            <UiText
              v-if="item.matchingFields.length"
              variant="xs"
              mono
              muted
              class="truncate"
            >
              {{ item.matchingFields.join(", ") }}
            </UiText>
          </button>
          <Button
            v-if="remainingCount > 0"
            variant="ghost"
            size="sm"
            class="h-7 w-full text-xs"
            @click="showMore"
          >
            {{
              i18n.t("spaces.http.graphql.showMore", {
                count: remainingCount,
              })
            }}
          </Button>
        </div>
      </template>
    </div>
  </aside>
</template>
