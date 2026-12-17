<script setup lang="ts">
import { Button } from '@/components/ui/shadcn/button'
import { Checkbox } from '@/components/ui/shadcn/checkbox'
import { Switch } from '@/components/ui/shadcn/switch'
import { useCopyToClipboard } from '@/composables'
import { i18n } from '@/electron'
import { decodeHtmlEntities, encodeHtmlEntities } from './htmlEntities'

const input = ref('')
const isDecode = ref(false)
const encodeNonAscii = ref(false)
const copy = useCopyToClipboard()

const title = computed(() => i18n.t('devtools:web.htmlEntities.label'))
const description = computed(() =>
  i18n.t('devtools:web.htmlEntities.description'),
)

const output = computed(() => {
  if (!input.value)
    return ''

  return isDecode.value
    ? decodeHtmlEntities(input.value)
    : encodeHtmlEntities(input.value, { encodeNonAscii: encodeNonAscii.value })
})
</script>

<template>
  <div class="space-y-6">
    <UiHeading
      :title="title"
      :description="description"
    />

    <div class="flex flex-wrap items-center gap-6">
      <div class="flex items-center gap-2">
        <UiText as="span">
          {{ i18n.t('devtools:web.htmlEntities.modes.encode') }}
        </UiText>
        <Switch
          :checked="isDecode"
          @update:checked="isDecode = $event"
        />
        <UiText as="span">
          {{ i18n.t('devtools:web.htmlEntities.modes.decode') }}
        </UiText>
      </div>

      <label
        v-if="!isDecode"
        class="flex items-center gap-2"
      >
        <Checkbox
          :model-value="encodeNonAscii"
          @update:model-value="encodeNonAscii = $event === true"
        />
        <UiText as="span">
          {{ i18n.t('devtools:web.htmlEntities.encodeNonAscii') }}
        </UiText>
      </label>
    </div>

    <div class="space-y-2">
      <UiHeading
        :title="i18n.t('devtools:form.input')"
        :level="3"
      />
      <UiInput
        v-model="input"
        type="textarea"
        :rows="5"
        :placeholder="i18n.t('devtools:web.htmlEntities.placeholder')"
        class="font-mono text-xs"
        clearable
      />
    </div>

    <div class="space-y-4">
      <UiHeading
        :title="i18n.t('devtools:form.output')"
        :level="3"
      />
      <pre class="bg-muted/40 border-border scrollbar max-h-80 min-h-24 overflow-auto rounded-lg border p-3 font-mono text-xs leading-relaxed break-words whitespace-pre-wrap">{{ output }}</pre>
      <Button
        variant="outline"
        :disabled="!output"
        @click="copy(output)"
      >
        {{ i18n.t('button.copy') }}
      </Button>
    </div>
  </div>
</template>
