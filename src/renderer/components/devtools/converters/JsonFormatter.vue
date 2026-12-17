<script setup lang="ts">
import type { JsonFormatMode, JsonIndent } from './jsonFormatter'
import { Button } from '@/components/ui/shadcn/button'
import { Checkbox } from '@/components/ui/shadcn/checkbox'
import * as Select from '@/components/ui/shadcn/select'
import * as Tabs from '@/components/ui/shadcn/tabs'
import { useCopyToClipboard } from '@/composables'
import { i18n } from '@/electron'
import { formatJson } from './jsonFormatter'

const input = ref('')
const mode = ref<JsonFormatMode>('pretty')
const indent = ref<JsonIndent>('2')
const sortKeys = ref(false)
const copy = useCopyToClipboard()

const title = computed(() =>
  i18n.t('devtools:converters.jsonFormatter.label'),
)
const description = computed(() =>
  i18n.t('devtools:converters.jsonFormatter.description'),
)

const result = computed(() =>
  formatJson(input.value, {
    mode: mode.value,
    indent: indent.value,
    sortKeys: sortKeys.value,
  }),
)

const output = computed(() => (result.value.ok ? result.value.output : ''))
const errorMessage = computed(() =>
  result.value.ok
    ? ''
    : i18n.t(`devtools:converters.jsonFormatter.errors.${result.value.error}`),
)
</script>

<template>
  <div class="space-y-6">
    <UiHeading
      :title="title"
      :description="description"
    />

    <div class="flex flex-wrap items-center gap-4">
      <Tabs.Tabs v-model="mode">
        <Tabs.TabsList>
          <Tabs.TabsTrigger value="pretty">
            {{ i18n.t('devtools:converters.jsonFormatter.modes.pretty') }}
          </Tabs.TabsTrigger>
          <Tabs.TabsTrigger value="minify">
            {{ i18n.t('devtools:converters.jsonFormatter.modes.minify') }}
          </Tabs.TabsTrigger>
          <Tabs.TabsTrigger value="escape">
            {{ i18n.t('devtools:converters.jsonFormatter.modes.escape') }}
          </Tabs.TabsTrigger>
          <Tabs.TabsTrigger value="unescape">
            {{ i18n.t('devtools:converters.jsonFormatter.modes.unescape') }}
          </Tabs.TabsTrigger>
        </Tabs.TabsList>
      </Tabs.Tabs>

      <Select.Select
        v-if="mode === 'pretty' || mode === 'unescape'"
        v-model="indent"
      >
        <Select.SelectTrigger class="w-32">
          <Select.SelectValue />
        </Select.SelectTrigger>
        <Select.SelectContent>
          <Select.SelectItem value="2">
            {{ i18n.t('devtools:converters.jsonFormatter.indents.spaces2') }}
          </Select.SelectItem>
          <Select.SelectItem value="4">
            {{ i18n.t('devtools:converters.jsonFormatter.indents.spaces4') }}
          </Select.SelectItem>
          <Select.SelectItem value="tab">
            {{ i18n.t('devtools:converters.jsonFormatter.indents.tab') }}
          </Select.SelectItem>
        </Select.SelectContent>
      </Select.Select>

      <label
        v-if="mode !== 'escape'"
        class="flex items-center gap-2"
      >
        <Checkbox
          :model-value="sortKeys"
          @update:model-value="sortKeys = $event === true"
        />
        <UiText as="span">
          {{ i18n.t('devtools:converters.jsonFormatter.sortKeys') }}
        </UiText>
      </label>
    </div>

    <div class="grid gap-4 md:grid-cols-2">
      <div class="space-y-2">
        <div class="flex min-h-7 items-center justify-between gap-2">
          <UiHeading
            :title="i18n.t('devtools:form.input')"
            :level="3"
            class="mb-0"
          />
        </div>
        <UiInput
          v-model="input"
          type="textarea"
          :placeholder="i18n.t('devtools:converters.jsonFormatter.placeholder')"
          :error="errorMessage"
          class="h-96 resize-none font-mono text-xs"
          clearable
        />
      </div>

      <div class="space-y-2">
        <div class="flex min-h-7 items-center justify-between gap-2">
          <UiHeading
            :title="i18n.t('devtools:form.output')"
            :level="3"
            class="mb-0"
          />
          <Button
            variant="outline"
            size="sm"
            :disabled="!output"
            @click="copy(output)"
          >
            {{ i18n.t('button.copy') }}
          </Button>
        </div>
        <pre
          v-if="output"
          class="bg-muted/40 border-border scrollbar h-96 overflow-auto rounded-lg border p-3 font-mono text-xs leading-relaxed"
        >{{ output }}</pre>
        <div
          v-else
          class="border-border flex h-96 items-center justify-center rounded-lg border border-dashed p-3 text-center"
        >
          <UiText muted>
            {{ i18n.t('devtools:converters.jsonFormatter.empty') }}
          </UiText>
        </div>
      </div>
    </div>
  </div>
</template>
