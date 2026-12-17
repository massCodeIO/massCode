<script setup lang="ts">
import { escapeCode, highlightCode } from '@/components/ai/highlight'
import { languages } from '@/components/editor/grammars/languages'
import * as Select from '@/components/ui/shadcn/select'
import * as Tooltip from '@/components/ui/shadcn/tooltip'
import { useTheme } from '@/composables'
import { splitExcerpt } from '@/composables/command-palette/paletteSearch'
import { useGlobalPicker } from '@/composables/useGlobalPicker'
import { i18n, ipc } from '@/electron'
import { cn, isMac } from '@/utils'
import {
  Check,
  Code2,
  Folder,
  LoaderCircle,
  Search,
  Sparkles,
} from 'lucide-vue-next'
import '@/components/cm-extensions/codeTokens.css'

const ALL_FOLDERS_VALUE = '__all__'
const MAX_PREVIEW_CHARS = 20_000
const MAX_PREVIEW_LINES = 300
const HIGHLIGHT_FALLBACK_DELAY_MS = 50
const HIGHLIGHT_CACHE_LIMIT = 100

const { editorThemeName } = useTheme()
const editorThemeClasses = computed(() =>
  editorThemeName.value
    .split(/\s+/)
    .filter(Boolean)
    .map(name => `cm-s-${name}`),
)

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
  showLoadingSpinner,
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
const isFolderSelectOpen = ref(false)
const highlightedHtml = ref('')
const isPreviewTruncated = ref(false)
const previewLinesCount = ref(0)
const displayedLanguageLabel = ref('')
const highlightCache = new Map<string, string>()
let highlightGeneration = 0
let highlightFallbackTimer: ReturnType<typeof setTimeout> | null = null

function clearHighlightFallbackTimer() {
  if (highlightFallbackTimer) {
    clearTimeout(highlightFallbackTimer)
    highlightFallbackTimer = null
  }
}

function getLanguageDisplayLabel(languageId?: string): string {
  if (!languageId)
    return ''
  return (
    languages.find(language => language.value === languageId)?.name
    ?? languageId
  )
}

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
    activeSnippet.value?.id,
    activeFragment.value?.id,
    activeFragment.value?.value,
    activeFragment.value?.language,
  ] as const,
  async ([snippetId, fragmentId, value, language]) => {
    const generation = ++highlightGeneration
    clearHighlightFallbackTimer()

    if (!snippetId) {
      highlightedHtml.value = ''
      isPreviewTruncated.value = false
      previewLinesCount.value = 0
      displayedLanguageLabel.value = ''
      return
    }

    // Пока детали нового сниппета ещё грузятся, держим предыдущее превью,
    // чтобы не вспыхивала пустая/серая панель при быстром переборе стрелками.
    if (!fragmentId)
      return

    const langLabel = getLanguageDisplayLabel(language)

    if (!value) {
      highlightedHtml.value = ''
      isPreviewTruncated.value = false
      previewLinesCount.value = 0
      displayedLanguageLabel.value = langLabel
      return
    }

    const preview = slicePreviewText(value)
    const cacheKey = `${fragmentId}:${language || 'plain_text'}:${preview.text.length}:${preview.text.slice(0, 64)}`
    const cachedHtml = highlightCache.get(cacheKey)

    if (cachedHtml !== undefined) {
      highlightedHtml.value = cachedHtml
      isPreviewTruncated.value = preview.truncated
      previewLinesCount.value = preview.totalLines
      displayedLanguageLabel.value = langLabel
      return
    }

    highlightFallbackTimer = setTimeout(() => {
      highlightFallbackTimer = null
      if (generation !== highlightGeneration)
        return
      highlightedHtml.value = escapeCode(preview.text)
      isPreviewTruncated.value = preview.truncated
      previewLinesCount.value = preview.totalLines
      displayedLanguageLabel.value = langLabel
    }, HIGHLIGHT_FALLBACK_DELAY_MS)

    const html = await highlightCode(preview.text, language || 'plain_text')
    if (generation !== highlightGeneration)
      return

    clearHighlightFallbackTimer()
    if (highlightCache.size >= HIGHLIGHT_CACHE_LIMIT) {
      const oldestKey = highlightCache.keys().next().value
      if (oldestKey !== undefined)
        highlightCache.delete(oldestKey)
    }
    highlightCache.set(cacheKey, html)

    highlightedHtml.value = html
    isPreviewTruncated.value = preview.truncated
    previewLinesCount.value = preview.totalLines
    displayedLanguageLabel.value = langLabel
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

  const hints: { label: string, keys: string[], action: () => void }[] = [
    {
      label: primaryLabel,
      keys: ['↵'],
      action: () => {
        void execute()
      },
    },
    {
      label: altLabel,
      keys: [modKeyLabel, '↵'],
      action: () => {
        void execute(actionMode.value === 'paste' ? 'copy' : 'paste')
      },
    },
  ]

  if (activeContentsMeta.value.length > 1) {
    hints.push({
      label: i18n.t('globalPicker.hints.switchTab'),
      keys: ['Tab'],
      action: () => {
        cycleFragment(1)
      },
    })
  }

  hints.push(
    {
      label: i18n.t('globalPicker.hints.openInApp'),
      keys: [modKeyLabel, 'O'],
      action: () => {
        void openInApp()
      },
    },
    {
      label: i18n.t('globalPicker.hints.close'),
      keys: ['Esc'],
      action: () => {
        void hide()
      },
    },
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

watch(isFolderSelectOpen, (open) => {
  if (!open) {
    requestAnimationFrame(() => {
      focusInput()
    })
  }
})

onBeforeUpdate(() => {
  listItemRefs.value = []
})

function handleKeydown(event: KeyboardEvent) {
  if (event.defaultPrevented || isFolderSelectOpen.value)
    return

  const target = event.target as HTMLElement | null
  if (target?.closest('[data-slot="select-content"], [data-slot="select-trigger"]'))
    return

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

function handleWindowBlur() {
  isFolderSelectOpen.value = false
}

onMounted(() => {
  window.addEventListener('keydown', handleKeydown)
  window.addEventListener('blur', handleWindowBlur)
  ipc.on('system:global-picker:shown', () => {
    isFolderSelectOpen.value = false
    highlightCache.clear()
    void refreshOnShow().then(() => focusInput())
  })
  void refreshOnShow().then(() => focusInput())
})

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeydown)
  window.removeEventListener('blur', handleWindowBlur)
  ipc.removeListeners('system:global-picker:shown')
  clearHighlightFallbackTimer()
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
        @input="scheduleSearch"
      >
      <LoaderCircle
        v-if="isSemanticSearching"
        class="text-muted-foreground size-3.5 shrink-0 animate-spin"
      />
      <Select.Select
        v-model="folderSelectValue"
        v-model:open="isFolderSelectOpen"
      >
        <Select.SelectTrigger class="h-7 w-40 shrink-0 text-xs">
          <span class="flex min-w-0 flex-1 items-center gap-1.5">
            <Folder class="text-muted-foreground size-3.5 shrink-0" />
            <Select.SelectValue class="truncate" />
          </span>
        </Select.SelectTrigger>
        <Select.SelectContent
          @close-auto-focus="(event: Event) => {
            event.preventDefault();
            focusInput();
          }"
        >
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

        <div class="relative min-h-0 flex-1">
          <div class="scrollbar h-full overflow-y-auto p-3 pb-8">
            <div
              v-if="!activeSnippet"
              class="h-full"
            >
              <UiEmptyPlaceholder :text="i18n.t('globalPicker.noSelection')" />
            </div>
            <div
              v-else-if="showLoadingSpinner"
              class="text-muted-foreground flex h-full items-center justify-center"
            >
              <LoaderCircle class="size-4 animate-spin" />
            </div>
            <UiEmptyPlaceholder
              v-else-if="activeFragment && !activeFragment.value"
              :text="i18n.t('globalPicker.emptyFragment')"
            />
            <template v-else-if="highlightedHtml">
              <!-- eslint-disable-next-line vue/no-v-html -->
              <pre
                :class="editorThemeClasses"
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
          <div
            v-if="activeSnippet && !showLoadingSpinner && displayedLanguageLabel"
            class="bg-background/80 text-muted-foreground border-border/60 pointer-events-none absolute right-2.5 bottom-2 rounded-sm border px-1.5 py-0.5 text-[11px] backdrop-blur-xs"
          >
            {{ displayedLanguageLabel }}<template v-if="previewLinesCount > 0">
              · {{ i18n.t("globalPicker.linesCount", { count: previewLinesCount }) }}
            </template>
          </div>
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
      <button
        v-for="hint in footerHints"
        :key="hint.label"
        type="button"
        class="hover:text-foreground flex cursor-default items-center gap-1.5 transition-colors outline-none"
        @click="hint.action()"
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
      </button>
    </div>
  </div>
</template>
