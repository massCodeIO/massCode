<script setup lang="ts">
import type { TextDiffMode } from './TextDiffViewer.vue'
import { lineEndingChange } from '@/components/ai/lineEndings'
import { getJsonDiffFontVariables } from '@/components/devtools/compare/fontVariables'
import { Badge } from '@/components/ui/shadcn/badge'
import { Button } from '@/components/ui/shadcn/button'
import { Checkbox } from '@/components/ui/shadcn/checkbox'
import { Switch } from '@/components/ui/shadcn/switch'
import { useEditor } from '@/composables'
import { i18n } from '@/electron'
import { ArrowLeftRight, Trash2 } from 'lucide-vue-next'
import { computeTextDiffStats, normalizeTextForCompare } from './textDiff'

const { settings: editorSettings } = useEditor()

const originalText = ref('')
const modifiedText = ref('')
const mode = ref<TextDiffMode>('side-by-side')
const ignoreWhitespace = ref(false)
const ignoreCase = ref(false)
const collapseUnchanged = ref(true)
const leftTargetScrollTop = ref(0)
const leftTargetScrollLeft = ref(0)
const rightTargetScrollTop = ref(0)
const rightTargetScrollLeft = ref(0)

const title = computed(() => i18n.t('devtools:compare.textDiff.label'))
const description = computed(() =>
  i18n.t('devtools:compare.textDiff.description'),
)
const fontVariables = computed(() => getJsonDiffFontVariables(editorSettings))

const compareOptions = computed(() => ({
  ignoreWhitespace: ignoreWhitespace.value,
  ignoreCase: ignoreCase.value,
}))

const normalizedOriginal = computed(() =>
  normalizeTextForCompare(originalText.value, compareOptions.value),
)

const normalizedModified = computed(() =>
  normalizeTextForCompare(modifiedText.value, compareOptions.value),
)

const stats = computed(() =>
  computeTextDiffStats(
    originalText.value,
    modifiedText.value,
    compareOptions.value,
  ),
)

const isEmpty = computed(() => !originalText.value && !modifiedText.value)
const identicalLineEndings = computed(() =>
  lineEndingChange(originalText.value, modifiedText.value),
)

function swapTexts() {
  const prev = originalText.value
  originalText.value = modifiedText.value
  modifiedText.value = prev
}

function clearTexts() {
  originalText.value = ''
  modifiedText.value = ''
}

function syncLeftEditorScroll(position: { top: number, left: number }) {
  rightTargetScrollTop.value = position.top
  rightTargetScrollLeft.value = position.left
}

function syncRightEditorScroll(position: { top: number, left: number }) {
  leftTargetScrollTop.value = position.top
  leftTargetScrollLeft.value = position.left
}
</script>

<template>
  <div
    class="flex h-full min-h-0 flex-col gap-6"
    :style="fontVariables"
  >
    <UiHeading
      :title="title"
      :description="description"
    />

    <div class="flex min-h-7 shrink-0 flex-wrap items-center justify-between gap-4">
      <div class="flex flex-wrap items-center gap-4">
        <div class="flex items-center gap-2">
          <UiText as="span">
            {{ i18n.t('devtools:compare.textDiff.modes.sideBySide') }}
          </UiText>
          <Switch
            :checked="mode === 'inline'"
            @update:checked="mode = $event ? 'inline' : 'side-by-side'"
          />
          <UiText as="span">
            {{ i18n.t('devtools:compare.textDiff.modes.inline') }}
          </UiText>
        </div>

        <label class="flex items-center gap-2">
          <Checkbox
            :model-value="ignoreWhitespace"
            @update:model-value="ignoreWhitespace = $event === true"
          />
          <UiText as="span">
            {{ i18n.t('devtools:compare.textDiff.options.ignoreWhitespace') }}
          </UiText>
        </label>

        <label class="flex items-center gap-2">
          <Checkbox
            :model-value="ignoreCase"
            @update:model-value="ignoreCase = $event === true"
          />
          <UiText as="span">
            {{ i18n.t('devtools:compare.textDiff.options.ignoreCase') }}
          </UiText>
        </label>

        <label class="flex items-center gap-2">
          <Checkbox
            :model-value="collapseUnchanged"
            @update:model-value="collapseUnchanged = $event === true"
          />
          <UiText as="span">
            {{ i18n.t('devtools:compare.textDiff.options.collapseUnchanged') }}
          </UiText>
        </label>
      </div>

      <div class="flex items-center gap-2">
        <template v-if="!isEmpty && stats.hasChanges">
          <Badge
            variant="outline"
            class="bg-diff-added-bg font-mono"
          >
            {{ i18n.t('devtools:compare.textDiff.stats.added', { count: stats.addedLines }) }}
          </Badge>
          <Badge
            variant="outline"
            class="bg-diff-removed-bg font-mono"
          >
            {{ i18n.t('devtools:compare.textDiff.stats.removed', { count: stats.removedLines }) }}
          </Badge>
        </template>

        <Button
          variant="outline"
          size="sm"
          :disabled="isEmpty"
          @click="swapTexts"
        >
          <ArrowLeftRight class="size-3.5" />
          {{ i18n.t('devtools:compare.textDiff.swap') }}
        </Button>
        <Button
          variant="outline"
          size="sm"
          :disabled="isEmpty"
          @click="clearTexts"
        >
          <Trash2 class="size-3.5" />
          {{ i18n.t('devtools:compare.textDiff.clear') }}
        </Button>
      </div>
    </div>

    <div class="grid shrink-0 gap-3 md:grid-cols-2">
      <div class="space-y-2">
        <UiHeading
          :title="i18n.t('devtools:compare.textDiff.original')"
          :level="3"
        />
        <DevtoolsCompareJsonDiffInput
          v-model="originalText"
          language="plain"
          :placeholder="i18n.t('devtools:compare.textDiff.originalPlaceholder')"
          :scroll-top="leftTargetScrollTop"
          :scroll-left="leftTargetScrollLeft"
          @scroll="syncLeftEditorScroll"
        />
      </div>
      <div class="space-y-2">
        <UiHeading
          :title="i18n.t('devtools:compare.textDiff.modified')"
          :level="3"
        />
        <DevtoolsCompareJsonDiffInput
          v-model="modifiedText"
          language="plain"
          :placeholder="i18n.t('devtools:compare.textDiff.modifiedPlaceholder')"
          :scroll-top="rightTargetScrollTop"
          :scroll-left="rightTargetScrollLeft"
          @scroll="syncRightEditorScroll"
        />
      </div>
    </div>

    <UiText
      v-if="isEmpty"
      as="div"
      muted
      class="flex flex-1 items-center justify-center py-8 text-center"
    >
      {{ i18n.t('devtools:compare.textDiff.empty') }}
    </UiText>

    <div
      v-else-if="!stats.hasChanges"
      class="bg-muted/40 border-border space-y-1 rounded-lg border px-4 py-6 text-center"
    >
      <UiText
        as="div"
        muted
      >
        {{ i18n.t('devtools:compare.textDiff.identical') }}
      </UiText>
      <UiText
        v-if="identicalLineEndings"
        as="div"
        variant="caption"
        muted
      >
        {{ i18n.t('devtools:compare.textDiff.lineEndingsChanged', { before: identicalLineEndings.before.toUpperCase(), after: identicalLineEndings.after.toUpperCase() }) }}
      </UiText>
    </div>

    <DevtoolsCompareTextDiffViewer
      v-else
      class="min-h-0 flex-1"
      :before="normalizedOriginal"
      :after="normalizedModified"
      :raw-before="originalText"
      :raw-after="modifiedText"
      :mode="mode"
      :collapse-unchanged="collapseUnchanged"
    />
  </div>
</template>
