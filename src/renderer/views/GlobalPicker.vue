<script setup lang="ts">
import { escapeCode, highlightCode } from '@/components/ai/highlight'
import { Badge } from '@/components/ui/shadcn/badge'
import { Button } from '@/components/ui/shadcn/button'
import * as Select from '@/components/ui/shadcn/select'
import * as Tooltip from '@/components/ui/shadcn/tooltip'
import { useTheme } from '@/composables'
import { splitExcerpt } from '@/composables/command-palette/paletteSearch'
import { useGlobalPicker } from '@/composables/useGlobalPicker'
import { i18n, ipc } from '@/electron'
import { cn, isMac } from '@/utils'
import {
  Check,
  ClipboardPaste,
  Code2,
  Copy,
  Folder,
  LoaderCircle,
  Search,
  Sparkles,
} from 'lucide-vue-next'
import '@/components/cm-extensions/codeTokens.css'

const ALL_FOLDERS_VALUE = '__all__'
const MAX_PREVIEW_CHARS = 20_000
const MAX_PREVIEW_LINES = 300

const { editorThemeName } = useTheme()

const {
  query,
  selectedFolderId,
  folders,
  results,
  strongCount,
  activeIndex,
  activeSnippet,
  activeContentsMeta,
  activeContentIndex,
  activeFragment,
  isSemanticSearching,
  isLoadingDetail,
  actionMode,
  copiedFeedback,
  hasQuery,
  frequentCount,
  hasWeakSection,
  runSearchNow,
  scheduleSearch,
  refreshOnShow,
  selectSnippet,
  moveSnippetSelection,
  selectFragment,
  cycleFragment,
  execute,
  openInApp,
  hide,
  dispose,
} = useGlobalPicker()

const searchInputRef = useTemplateRef<HTMLInputElement>('searchInputRef')
const listItemRefs = ref<HTMLElement[]>([])
const highlightedHtml = ref('')
const isPreviewTruncated = ref(false)
const previewLinesCount = ref(0)
let highlightGeneration = 0

function slicePreviewText(value: string) {
  const lines = value.split(/\r\n|\r|\n/)
  const totalLines = lines.length
  let truncated = false
  let text = value

  if (lines.length > MAX_PREVIEW_LINES) {
    text = lines.slice(0, MAX_PREVIEW_LINES).join('\n')
    truncated = true
  }
  if (text.length > MAX_PREVIEW_CHARS) {
    text = text.slice(0, MAX_PREVIEW_CHARS)
    truncated = true
  }

  return { text, truncated, totalLines }
}

watch(
  () => [
    activeFragment.value?.id,
    activeFragment.value?.value,
    activeFragment.value?.language,
  ] as const,
  async ([fragmentId, value, language]) => {
    const generation = ++highlightGeneration
    if (!fragmentId || !value) {
      highlightedHtml.value = ''
      isPreviewTruncated.value = false
      previewLinesCount.value = 0
      return
    }

    const preview = slicePreviewText(value)
    isPreviewTruncated.value = preview.truncated
    previewLinesCount.value = preview.totalLines
    highlightedHtml.value = escapeCode(preview.text)

    const html = await highlightCode(preview.text, language || 'plain_text')
    if (generation === highlightGeneration) {
      highlightedHtml.value = html
    }
  },
  { immediate: true },
)

const folderSelectValue = computed({
  get: () =>
    selectedFolderId.value !== undefined
      ? String(selectedFolderId.value)
      : ALL_FOLDERS_VALUE,
  set: (value: string) => {
    selectedFolderId.value
      = value === ALL_FOLDERS_VALUE ? undefined : Number(value)
    void runSearchNow()
    focusInput()
  },
})

const modKeyLabel = isMac ? '⌘' : 'Ctrl'

const footerResultsCount = computed(() =>
  results.value.length > 0
    ? i18n.t('commandPalette.footer.resultsCount', {
        count: results.value.length,
      })
    : '',
)

const footerHints = computed(() => {
  const primaryLabel
    = actionMode.value === 'paste'
      ? i18n.t('globalPicker.hints.paste')
      : i18n.t('globalPicker.hints.copy')
  const altLabel
    = actionMode.value === 'paste'
      ? i18n.t('globalPicker.hints.copy')
      : i18n.t('globalPicker.hints.paste')

  const hints: { label: string, keys: string[] }[] = [
    { label: primaryLabel, keys: ['↵'] },
  ]

  if (activeContentsMeta.value.length > 1) {
    hints.push({
      label: i18n.t('globalPicker.hints.switchTab'),
      keys: ['Tab'],
    })
  }

  hints.push(
    { label: altLabel, keys: [modKeyLabel, '↵'] },
    { label: i18n.t('globalPicker.hints.openInApp'), keys: [modKeyLabel, 'O'] },
    { label: i18n.t('globalPicker.hints.close'), keys: ['Esc'] },
  )

  return hints
})

function getSectionHeading(index: number): string {
  if (!hasQuery.value && frequentCount.value > 0) {
    if (index === 0)
      return i18n.t('globalPicker.groups.recent')
    if (index === frequentCount.value && frequentCount.value < results.value.length)
      return i18n.t('globalPicker.groups.all')
  }

  if (hasWeakSection.value && index === strongCount.value) {
    return i18n.t('commandPalette.groups.possiblyRelated')
  }

  return ''
}

function focusInput() {
  nextTick(() => {
    searchInputRef.value?.focus()
  })
}

watch(activeIndex, (index) => {
  nextTick(() => {
    listItemRefs.value[index]?.scrollIntoView({ block: 'nearest' })
  })
})

watch(query, () => {
  scheduleSearch()
})

function handleKeydown(event: KeyboardEvent) {
  const mod = isMac ? event.metaKey : event.ctrlKey

  if (event.key === 'Escape') {
    event.preventDefault()
    void hide()
    return
  }

  if (event.key === 'ArrowDown') {
    event.preventDefault()
    moveSnippetSelection(1)
    return
  }

  if (event.key === 'ArrowUp') {
    event.preventDefault()
    moveSnippetSelection(-1)
    return
  }

  if (event.key === 'Tab') {
    event.preventDefault()
    cycleFragment(event.shiftKey ? -1 : 1)
    return
  }

  if (mod && !event.shiftKey && !event.altKey && /^[1-9]$/.test(event.key)) {
    event.preventDefault()
    selectFragment(Number(event.key) - 1)
    return
  }

  if (mod && !event.shiftKey && !event.altKey && event.code === 'KeyO') {
    event.preventDefault()
    void openInApp()
    return
  }

  if (event.key === 'Enter') {
    event.preventDefault()
    if (mod) {
      const altMode = actionMode.value === 'paste' ? 'copy' : 'paste'
      void execute(altMode)
    }
    else {
      void execute()
    }
  }
}

onMounted(() => {
  window.addEventListener('keydown', handleKeydown)
  ipc.on('system:global-picker:shown', () => {
    void refreshOnShow().then(() => focusInput())
  })
  void refreshOnShow().then(() => focusInput())
})

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeydown)
  ipc.removeListeners('system:global-picker:shown')
  dispose()
})
</script>

<template>
  <div
    class="bg-background text-foreground border-border flex h-screen w-screen flex-col overflow-hidden border select-none"
  >
    <!-- Верхняя панель поиска и фильтра по папке -->
    <div class="border-border flex h-11 shrink-0 items-center gap-2 border-b px-3">
      <Search class="text-muted-foreground size-4 shrink-0" />
      <input
        ref="searchInputRef"
        v-model="query"
        type="text"
        :placeholder="i18n.t('globalPicker.searchPlaceholder')"
        class="placeholder:text-muted-foreground min-w-0 flex-1 bg-transparent text-sm outline-none"
      >
      <LoaderCircle
        v-if="isSemanticSearching"
        class="text-muted-foreground size-3.5 shrink-0 animate-spin"
      />
      <Select.Select v-model="folderSelectValue">
        <Select.SelectTrigger class="h-7 w-40 shrink-0 text-xs">
          <Folder class="text-muted-foreground mr-1 size-3.5 shrink-0" />
          <Select.SelectValue />
        </Select.SelectTrigger>
        <Select.SelectContent>
          <Select.SelectItem :value="ALL_FOLDERS_VALUE">
            {{ i18n.t("globalPicker.allFolders") }}
          </Select.SelectItem>
          <Select.SelectItem
            v-for="folder in folders"
            :key="folder.id"
            :value="String(folder.id)"
          >
            {{ folder.name }}
          </Select.SelectItem>
        </Select.SelectContent>
      </Select.Select>
    </div>

    <!-- Двухколоночное тело: список сниппетов слева, вкладки и превью справа -->
    <div class="grid min-h-0 flex-1 grid-cols-[44%_56%]">
      <!-- Список сниппетов -->
      <div
        role="listbox"
        class="border-border scrollbar min-h-0 overflow-y-auto border-r p-1"
      >
        <UiEmptyPlaceholder
          v-if="!results.length"
          :text="i18n.t('globalPicker.empty')"
        />
        <template
          v-for="(item, index) in results"
          :key="item.id"
        >
          <UiText
            v-if="getSectionHeading(index)"
            as="div"
            variant="caption"
            weight="medium"
            class="text-muted-foreground px-2 py-1"
            :class="index > 0 ? 'mt-1' : ''"
          >
            {{ getSectionHeading(index) }}
          </UiText>
          <button
            :ref="(el) => { if (el) listItemRefs[index] = el as HTMLElement }"
            type="button"
            role="option"
            :aria-selected="index === activeIndex"
            :class="
              cn(
                'relative flex min-h-11 w-full cursor-default items-start gap-2 rounded-sm px-2 py-1.5 text-left text-sm outline-hidden select-none',
                index === activeIndex
                  ? 'bg-accent text-accent-foreground'
                  : 'hover:bg-muted/50',
              )
            "
            @click="selectSnippet(index)"
            @dblclick="execute()"
          >
            <Code2 class="text-muted-foreground mt-[2px] size-4 shrink-0" />
            <div class="min-w-0 flex-1">
              <div class="flex min-w-0 items-center gap-1.5">
                <UiText
                  as="div"
                  variant="sm"
                  weight="medium"
                  :muted="hasWeakSection && index >= strongCount && index !== activeIndex"
                  class="min-w-0 flex-1 truncate"
                >
                  {{ item.name || i18n.t("globalPicker.untitled") }}
                </UiText>
                <Tooltip.Tooltip
                  v-if="item.reason === 'meaning' || item.reason === 'both'"
                >
                  <Tooltip.TooltipTrigger as-child>
                    <Sparkles
                      class="text-muted-foreground size-3 shrink-0"
                      :aria-label="i18n.t(`commandPalette.match.${item.reason}`)"
                    />
                  </Tooltip.TooltipTrigger>
                  <Tooltip.TooltipContent>
                    {{ i18n.t(`commandPalette.match.${item.reason}`) }}
                  </Tooltip.TooltipContent>
                </Tooltip.Tooltip>
              </div>

              <div
                v-if="item.folder || item.contents.length > 1"
                class="flex min-w-0 items-center gap-1"
              >
                <UiText
                  v-if="item.folder"
                  as="span"
                  variant="caption"
                  class="text-muted-foreground min-w-0 truncate"
                >
                  {{ item.folder.name }}
                </UiText>
                <UiText
                  v-if="item.folder && item.contents.length > 1"
                  as="span"
                  variant="caption"
                  class="text-muted-foreground shrink-0"
                >
                  ·
                </UiText>
                <UiText
                  v-if="item.contents.length > 1"
                  as="span"
                  variant="caption"
                  class="text-muted-foreground shrink-0 whitespace-nowrap"
                >
                  {{ i18n.t("globalPicker.fragmentsCount", { count: item.contents.length }) }}
                </UiText>
              </div>

              <UiText
                v-if="item.excerpt"
                as="div"
                variant="caption"
                class="text-muted-foreground truncate"
              >
                <span
                  v-for="(segment, segIndex) in splitExcerpt(
                    item.excerpt.text,
                    item.excerpt.ranges,
                  )"
                  :key="segIndex"
                  :class="segment.match ? 'text-foreground font-medium' : undefined"
                  v-text="segment.text"
                />
              </UiText>
            </div>
          </button>
        </template>
      </div>

      <!-- Вкладки фрагментов и превью -->
      <div class="flex min-h-0 flex-col">
        <div
          v-if="activeSnippet && activeContentsMeta.length > 1"
          class="border-border scrollbar flex shrink-0 items-center gap-1 overflow-x-auto border-b px-2 py-1.5"
        >
          <button
            v-for="(tab, tabIndex) in activeContentsMeta"
            :key="tab.id"
            type="button"
            :class="
              cn(
                'shrink-0 cursor-default rounded-sm px-2 py-1 text-xs transition-colors outline-none',
                tabIndex === activeContentIndex
                  ? 'bg-accent text-accent-foreground font-medium'
                  : 'text-muted-foreground hover:bg-muted/50',
              )
            "
            @click="selectFragment(tabIndex)"
          >
            {{ tab.label || i18n.t("globalPicker.fragmentFallback", { index: tabIndex + 1 }) }}
          </button>
        </div>

        <div
          v-if="activeSnippet && activeFragment"
          class="border-border flex h-8 shrink-0 items-center justify-between gap-2 border-b px-3"
        >
          <div class="flex min-w-0 items-center gap-2">
            <Badge
              variant="outline"
              class="text-muted-foreground font-mono text-[10px] font-normal"
            >
              {{ activeFragment.language }}
            </Badge>
            <UiText
              v-if="previewLinesCount > 0"
              as="span"
              variant="caption"
              class="text-muted-foreground truncate"
            >
              {{ i18n.t("globalPicker.linesCount", { count: previewLinesCount }) }}
            </UiText>
          </div>
          <div class="flex shrink-0 items-center gap-1">
            <Button
              size="sm"
              variant="ghost"
              class="h-6 px-2 text-xs"
              @click="execute('copy')"
            >
              <Copy class="mr-1 size-3" />
              {{ i18n.t("globalPicker.hints.copy") }}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              class="h-6 px-2 text-xs"
              @click="execute('paste')"
            >
              <ClipboardPaste class="mr-1 size-3" />
              {{ i18n.t("globalPicker.hints.paste") }}
            </Button>
          </div>
        </div>

        <div class="scrollbar relative min-h-0 flex-1 overflow-y-auto p-3">
          <div
            v-if="!activeSnippet"
            class="h-full"
          >
            <UiEmptyPlaceholder :text="i18n.t('globalPicker.noSelection')" />
          </div>
          <div
            v-else-if="isLoadingDetail && !activeFragment"
            class="text-muted-foreground flex h-full items-center justify-center"
          >
            <LoaderCircle class="size-4 animate-spin" />
          </div>
          <UiEmptyPlaceholder
            v-else-if="!activeFragment?.value"
            :text="i18n.t('globalPicker.emptyFragment')"
          />
          <template v-else>
            <!-- eslint-disable-next-line vue/no-v-html -->
            <pre
              :class="`cm-s-${editorThemeName}`"
              class="font-mono text-xs leading-relaxed break-words whitespace-pre-wrap select-text"
              v-html="highlightedHtml"
            />
            <UiText
              v-if="isPreviewTruncated"
              as="div"
              variant="caption"
              class="text-muted-foreground mt-2"
            >
              {{ i18n.t("globalPicker.previewTruncated") }}
            </UiText>
          </template>
        </div>
      </div>
    </div>

    <!-- Нижняя панель подсказок и inline-фидбека в стиле CommandPalette -->
    <div
      class="border-border text-muted-foreground flex h-7 shrink-0 items-center justify-end gap-3 border-t px-3 text-xs"
    >
      <span
        v-if="copiedFeedback"
        class="text-success mr-auto inline-flex items-center gap-1 truncate font-medium"
      >
        <Check class="size-3.5" />
        {{ i18n.t("globalPicker.copiedFeedback") }}
      </span>
      <span
        v-else-if="footerResultsCount"
        class="mr-auto truncate"
      >
        {{ footerResultsCount }}
      </span>
      <div
        v-for="hint in footerHints"
        :key="hint.label"
        class="flex items-center gap-1.5"
      >
        <span>{{ hint.label }}</span>
        <span class="flex items-center gap-0.5">
          <UiKbd
            v-for="key in hint.keys"
            :key="key"
          >
            {{ key }}
          </UiKbd>
        </span>
      </div>
    </div>
  </div>
</template>
