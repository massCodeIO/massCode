<script setup lang="ts">
import { Button } from '@/components/ui/shadcn/button'
import { Textarea } from '@/components/ui/shadcn/textarea'
import { i18n } from '@/electron'

defineProps<{
  disabled?: boolean
}>()

const emit = defineEmits<{
  preview: []
}>()

const curlText = defineModel<string>({ default: '' })
const panelRoot = ref<HTMLElement>()

defineExpose({
  focus: () => {
    panelRoot.value?.querySelector('textarea')?.focus()
  },
})

function onKeyDown(event: KeyboardEvent) {
  if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
    event.preventDefault()
    if (curlText.value.trim())
      emit('preview')
  }
}
</script>

<template>
  <div
    ref="panelRoot"
    class="space-y-2"
  >
    <div class="flex items-center justify-between gap-2">
      <UiText
        as="div"
        variant="xs"
        muted
        weight="medium"
      >
        {{ i18n.t("spaces.http.import.curlLabel") }}
      </UiText>
      <Button
        variant="outline"
        size="sm"
        :disabled="!curlText.trim() || disabled"
        @click="emit('preview')"
      >
        {{ i18n.t("spaces.http.import.curlPreview") }}
      </Button>
    </div>
    <Textarea
      v-model="curlText"
      :disabled="disabled"
      :placeholder="i18n.t('spaces.http.import.curlPlaceholder')"
      rows="6"
      class="scrollbar max-h-44 min-h-28 resize-y font-mono text-xs leading-relaxed"
      @keydown="onKeyDown"
    />
    <UiText
      as="p"
      variant="xs"
      muted
    >
      {{ i18n.t("spaces.http.import.curlHint") }}
    </UiText>
  </div>
</template>
