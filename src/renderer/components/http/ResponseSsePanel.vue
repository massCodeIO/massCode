<script setup lang="ts">
import { Button } from '@/components/ui/shadcn/button'
import { Input } from '@/components/ui/shadcn/input'
import {
  useCopyToClipboard,
  useDonations,
  useHttpExecute,
} from '@/composables'
import { useDateFormat } from '@/composables/useDateFormat'
import { i18n } from '@/electron'
import { cn } from '@/utils'
import {
  ArrowDownToLine,
  Braces,
  Copy,
  LoaderCircle,
  Search,
  Square,
  X,
} from 'lucide-vue-next'

const { lastResponse, isStreaming, stopStream } = useHttpExecute()
const { formatTime } = useDateFormat()
const copy = useCopyToClipboard()
const { incrementCopy } = useDonations()

const filterQuery = ref('')
const formatJson = ref(false)
const autoScroll = ref(true)
const listEl = useTemplateRef<HTMLElement>('listEl')

const events = computed(() => lastResponse.value?.sse?.events ?? [])
const droppedEvents = computed(
  () => lastResponse.value?.sse?.droppedEvents ?? 0,
)
const stopped = computed(() => lastResponse.value?.sse?.stopped === true)

const filteredEvents = computed(() => {
  const query = filterQuery.value.trim().toLowerCase()
  if (!query)
    return events.value
  return events.value.filter(
    item =>
      item.event.toLowerCase().includes(query)
      || item.data.toLowerCase().includes(query)
      || (item.id?.toLowerCase().includes(query) ?? false),
  )
})

function formatEventData(raw: string): string {
  if (!formatJson.value)
    return raw
  const trimmed = raw.trim()
  if (!trimmed.startsWith('{') && !trimmed.startsWith('['))
    return raw
  try {
    return JSON.stringify(JSON.parse(trimmed), null, 2)
  }
  catch {
    return raw
  }
}

function formatBytes(bytes: number): string {
  if (bytes < 1024)
    return `${bytes} B`
  if (bytes < 1024 * 1024)
    return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

function copyEventData(data: string) {
  if (!data)
    return
  void copy(data)
  incrementCopy('http')
}

function onScroll() {
  const el = listEl.value
  if (!el)
    return
  autoScroll.value = el.scrollHeight - el.scrollTop - el.clientHeight < 24
}

async function scrollToBottom() {
  await nextTick()
  const el = listEl.value
  if (el)
    el.scrollTop = el.scrollHeight
}

watch(
  () => filteredEvents.value.length,
  () => {
    if (autoScroll.value)
      void scrollToBottom()
  },
)

watch(autoScroll, (enabled) => {
  if (enabled)
    void scrollToBottom()
})
</script>

<template>
  <div class="flex h-full min-h-0 flex-col">
    <div
      class="border-border flex flex-wrap items-center gap-2 border-b px-3 py-1.5"
    >
      <div class="flex items-center gap-1.5">
        <span
          :class="
            cn(
              'size-2 rounded-full',
              isStreaming
                ? 'bg-success animate-pulse'
                : 'bg-muted-foreground/50',
            )
          "
        />
        <UiText
          variant="xs"
          weight="medium"
          :class="isStreaming ? 'text-success' : 'text-muted-foreground'"
        >
          {{
            i18n.t(
              isStreaming
                ? "spaces.http.sse.streaming"
                : stopped
                  ? "spaces.http.sse.stopped"
                  : "spaces.http.sse.ended",
            )
          }}
        </UiText>
      </div>

      <Button
        v-if="isStreaming"
        variant="outline"
        size="sm"
        class="h-6 gap-1 px-2 text-xs"
        @click="stopStream"
      >
        <Square class="size-3" />
        {{ i18n.t("spaces.http.sse.stop") }}
      </Button>

      <div class="relative min-w-[140px] flex-1">
        <Search
          class="text-muted-foreground pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2"
        />
        <Input
          v-model="filterQuery"
          class="h-7 pr-7 pl-7 text-xs"
          :placeholder="i18n.t('spaces.http.sse.filterPlaceholder')"
          :aria-label="i18n.t('spaces.http.sse.filterPlaceholder')"
        />
        <button
          v-if="filterQuery"
          type="button"
          class="text-muted-foreground hover:text-foreground absolute top-1/2 right-2 -translate-y-1/2"
          @click="filterQuery = ''"
        >
          <X class="size-3.5" />
        </button>
      </div>

      <div class="flex items-center gap-1">
        <UiActionButton
          :tooltip="i18n.t('spaces.http.sse.formatJson')"
          :aria-pressed="formatJson"
          :class="formatJson ? 'bg-accent text-accent-foreground' : ''"
          @click="formatJson = !formatJson"
        >
          <Braces class="size-4" />
        </UiActionButton>
        <UiActionButton
          :tooltip="i18n.t('spaces.http.sse.autoScroll')"
          :aria-pressed="autoScroll"
          :class="autoScroll ? 'bg-accent text-accent-foreground' : ''"
          @click="autoScroll = !autoScroll"
        >
          <ArrowDownToLine class="size-4" />
        </UiActionButton>
      </div>
    </div>

    <UiText
      v-if="droppedEvents > 0"
      variant="caption"
      muted
      class="border-border border-b px-3 py-1"
    >
      {{ i18n.t("spaces.http.sse.dropped", { count: droppedEvents }) }}
    </UiText>

    <div
      ref="listEl"
      class="scrollbar min-h-0 flex-1 overflow-y-auto"
      @scroll="onScroll"
    >
      <div
        v-if="isStreaming && !events.length"
        class="text-muted-foreground flex items-center gap-2 p-3 text-xs"
      >
        <LoaderCircle class="size-3.5 animate-spin" />
        <span>{{ i18n.t("spaces.http.sse.waiting") }}</span>
      </div>

      <UiText
        v-else-if="!events.length"
        as="p"
        variant="sm"
        muted
        class="p-3"
      >
        {{ i18n.t("spaces.http.sse.empty") }}
      </UiText>

      <UiText
        v-else-if="!filteredEvents.length"
        as="p"
        variant="sm"
        muted
        class="p-3"
      >
        {{ i18n.t("spaces.http.sse.noMatches") }}
      </UiText>

      <div
        v-for="item in filteredEvents"
        :key="item.index"
        class="border-border group space-y-1 border-b px-3 py-2"
      >
        <div class="flex flex-wrap items-center gap-2">
          <UiText
            variant="caption"
            mono
            muted
          >
            #{{ item.index }}
          </UiText>
          <span
            class="bg-muted text-foreground rounded px-1.5 py-0.5 font-mono text-[11px] font-medium"
          >
            {{ item.event }}
          </span>
          <span
            v-if="item.id !== undefined"
            class="border-border text-muted-foreground rounded border px-1.5 py-0.5 font-mono text-[11px]"
          >
            id: {{ item.id }}
          </span>
          <span
            v-if="item.retry !== undefined"
            class="border-border text-muted-foreground rounded border px-1.5 py-0.5 font-mono text-[11px]"
          >
            retry: {{ item.retry }}ms
          </span>
          <UiText
            variant="caption"
            muted
            class="ml-auto tabular-nums"
          >
            {{ formatTime(item.time) }} · {{ formatBytes(item.sizeBytes) }}
          </UiText>
          <UiActionButton
            :tooltip="i18n.t('spaces.http.sse.copyEvent')"
            class="opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
            @click="copyEventData(item.data)"
          >
            <Copy class="size-3.5" />
          </UiActionButton>
        </div>
        <UiText
          as="pre"
          variant="xs"
          class="font-mono break-words whitespace-pre-wrap select-text"
        >
          {{ formatEventData(item.data) }}
        </UiText>
      </div>
    </div>
  </div>
</template>
