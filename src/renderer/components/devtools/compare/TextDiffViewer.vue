<script setup lang="ts">
import { lineEndingChange } from '@/components/ai/lineEndings'
import { editorScrollbarTheme } from '@/components/cm-extensions/scrollbarTheme'
import { useTheme } from '@/composables/useTheme'
import { i18n } from '@/electron'
import { MergeView, unifiedMergeView } from '@codemirror/merge'
import { EditorState } from '@codemirror/state'
import { drawSelection, EditorView, lineNumbers } from '@codemirror/view'

export type TextDiffMode = 'side-by-side' | 'inline'

const props = defineProps<{
  before: string
  after: string
  rawBefore: string
  rawAfter: string
  mode: TextDiffMode
  collapseUnchanged: boolean
}>()

const { isDark } = useTheme()
const container = ref<HTMLElement>()
const endings = computed(() => lineEndingChange(props.rawBefore, props.rawAfter))

let mergeView: MergeView | undefined
let unifiedView: EditorView | undefined
let observer: MutationObserver | undefined

function makeCollapseAccessible() {
  container.value
    ?.querySelectorAll<HTMLElement>('.cm-collapsedLines')
    .forEach((element) => {
      element.setAttribute('role', 'button')
      element.tabIndex = 0
      element.setAttribute(
        'aria-label',
        `${element.textContent}. ${i18n.t('devtools:compare.textDiff.expand')}`,
      )
    })
}

function onKeydown(event: KeyboardEvent) {
  if (
    event.target instanceof HTMLElement
    && event.target.matches('.cm-collapsedLines')
    && (event.key === 'Enter' || event.key === ' ')
  ) {
    event.preventDefault()
    const editor = mergeView
      ? (event.target.closest('.cm-merge-a') ? mergeView.a : mergeView.b)
      : unifiedView
    event.target.click()
    editor?.contentDOM.focus({ preventScroll: true })
  }
}

function destroyViews() {
  mergeView?.destroy()
  mergeView = undefined
  unifiedView?.destroy()
  unifiedView = undefined
}

function buildTheme() {
  return EditorView.theme(
    {
      '&': {
        backgroundColor: 'var(--card)',
        color: 'var(--foreground)',
        fontSize: 'var(--json-diff-font-size, 12px)',
        fontFamily: 'var(--json-diff-font-family, var(--font-mono))',
      },
      '.cm-content': {
        padding: '8px 0',
        caretColor: 'transparent',
        lineHeight: 'var(--json-diff-line-height, 1.54)',
      },
      '.cm-line': { padding: '0 8px' },
      '.cm-gutters': {
        minHeight: '100%',
        backgroundColor: 'color-mix(in oklch, var(--muted) 45%, transparent)',
        color: 'var(--muted-foreground)',
        borderRight: '1px solid var(--border)',
      },
      '.cm-lineNumbers .cm-gutterElement': {
        minWidth: '3em',
        padding: '0 8px',
      },
      '&.cm-merge-a .cm-changedLine, .cm-deletedChunk': {
        backgroundColor: 'var(--diff-removed-bg)',
      },
      '&.cm-merge-b .cm-changedLine, &:not(.cm-merge-a) .cm-changedLine': {
        backgroundColor: 'var(--diff-added-bg)',
      },
      '.cm-deletedChunk': {
        padding: '0',
      },
      '.cm-deletedChunk .cm-deletedLine': {
        padding: '0 8px',
      },
      '&.cm-merge-a .cm-changedText, .cm-deletedChunk .cm-deletedText': {
        background:
          'color-mix(in oklch, var(--diff-removed-bg), var(--destructive) 24%)',
        borderRadius: '2px',
      },
      '&.cm-merge-b .cm-changedText, &:not(.cm-merge-a) .cm-changedText': {
        background:
          'color-mix(in oklch, var(--diff-added-bg), var(--foreground) 14%)',
        borderRadius: '2px',
      },
      '.cm-changeGutter, .cm-deletedLineGutter': {
        width: '18px',
        paddingLeft: '0',
      },
      '.cm-changedLineGutter, .cm-deletedLineGutter': {
        width: '18px',
        background: 'transparent !important',
        textAlign: 'center',
        color: 'var(--foreground)',
      },
      '&.cm-merge-a .cm-changedLineGutter::before, .cm-deletedLineGutter::before': {
        content: '\'−\'',
      },
      '&.cm-merge-b .cm-changedLineGutter::before, &:not(.cm-merge-a) .cm-changedLineGutter::before': {
        content: '\'+\'',
      },
      '.cm-collapsedLines': {
        background: 'var(--muted)',
        color: 'var(--muted-foreground)',
        border: 'none',
        borderBlock: '1px solid var(--border)',
        padding: '4px 8px',
        cursor: 'default',
      },
      '.cm-collapsedLines:focus-visible': {
        outline: '2px solid var(--ring)',
        outlineOffset: '-2px',
      },
      '.cm-selectionBackground, &.cm-focused .cm-selectionBackground': {
        backgroundColor:
          'color-mix(in oklch, var(--primary) 24%, transparent) !important',
      },
      ...editorScrollbarTheme,
    },
    { dark: isDark.value },
  )
}

function mountViewer() {
  destroyViews()
  if (!container.value)
    return

  const theme = buildTheme()
  const baseExtensions = (label: string) => [
    theme,
    lineNumbers(),
    drawSelection(),
    EditorState.readOnly.of(true),
    EditorView.editable.of(false),
    EditorView.contentAttributes.of({ 'tabindex': '0', 'aria-label': label }),
    EditorState.phrases.of({
      '$ unchanged lines': i18n.t('devtools:compare.textDiff.unchangedLines'),
    }),
  ]

  const collapseConfig = props.collapseUnchanged
    ? { margin: 3, minSize: 6 }
    : undefined

  if (props.mode === 'side-by-side') {
    mergeView = new MergeView({
      parent: container.value,
      a: {
        doc: props.before,
        extensions: baseExtensions(i18n.t('devtools:compare.textDiff.original')),
      },
      b: {
        doc: props.after,
        extensions: baseExtensions(i18n.t('devtools:compare.textDiff.modified')),
      },
      highlightChanges: true,
      gutter: true,
      collapseUnchanged: collapseConfig,
      diffConfig: { scanLimit: 2000, timeout: 150 },
    })
  }
  else {
    unifiedView = new EditorView({
      parent: container.value,
      doc: props.after,
      extensions: [
        ...baseExtensions(i18n.t('devtools:compare.textDiff.label')),
        unifiedMergeView({
          original: props.before,
          highlightChanges: true,
          gutter: true,
          mergeControls: false,
          collapseUnchanged: collapseConfig,
          diffConfig: { scanLimit: 2000, timeout: 150 },
        }),
      ],
    })
  }

  makeCollapseAccessible()
}

onMounted(() => {
  observer = new MutationObserver(makeCollapseAccessible)
  observer.observe(container.value!, { childList: true, subtree: true })
  mountViewer()
})

watch(
  () => [props.before, props.after, props.mode, props.collapseUnchanged, isDark.value],
  mountViewer,
)

onBeforeUnmount(() => {
  observer?.disconnect()
  destroyViews()
})
</script>

<template>
  <div class="flex h-full min-h-0 flex-col gap-3">
    <div
      v-if="endings"
      class="bg-muted/50 border-border shrink-0 rounded-md border px-3 py-2"
    >
      <UiText
        as="p"
        variant="caption"
        muted
      >
        {{ i18n.t('devtools:compare.textDiff.lineEndingsChanged', { before: endings.before.toUpperCase(), after: endings.after.toUpperCase() }) }}
      </UiText>
    </div>

    <div
      ref="container"
      class="diff-viewer min-h-0 flex-1 overflow-hidden"
      :class="
        mode === 'inline'
          ? 'diff-viewer-inline border-border bg-card rounded-md border'
          : 'diff-viewer-side'
      "
      @keydown="onKeydown"
    />
  </div>
</template>

<style scoped>
.diff-viewer-side :deep(.cm-mergeView) {
  height: 100%;
  overflow-y: auto;
  scrollbar-color: var(--scrollbar) transparent;
}
.diff-viewer-side :deep(.cm-mergeViewEditors) {
  min-height: 100%;
  gap: 0.75rem;
}
.diff-viewer-side :deep(.cm-mergeViewEditor) {
  display: flex;
  flex-direction: column;
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  background-color: var(--card);
  overflow: hidden;
}
.diff-viewer-side :deep(.cm-mergeViewEditor > .cm-editor) {
  flex: 1;
  min-height: 100% !important;
}
.diff-viewer-side :deep(.cm-mergeViewEditor > .cm-editor > .cm-scroller) {
  min-height: 100% !important;
}
.diff-viewer-inline :deep(.cm-editor) {
  height: 100%;
  overflow: auto;
  scrollbar-color: var(--scrollbar) transparent;
}
.diff-viewer-inline :deep(.cm-scroller) {
  min-height: 100%;
}
</style>
