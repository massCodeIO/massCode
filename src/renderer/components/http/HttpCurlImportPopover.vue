<script setup lang="ts">
import { Button } from '@/components/ui/shadcn/button'
import * as Popover from '@/components/ui/shadcn/popover'
import { Textarea } from '@/components/ui/shadcn/textarea'
import { i18n } from '@/electron'
import { Terminal } from 'lucide-vue-next'

const props = defineProps<{
  disabled?: boolean
}>()

const emit = defineEmits<{
  import: [command: string, onSuccess: () => void]
}>()

const open = ref(false)
const command = ref('')

watch(open, (value) => {
  if (!value)
    command.value = ''
})

function submit() {
  const value = command.value.trim()
  if (!value || props.disabled)
    return
  emit('import', value, () => {
    open.value = false
  })
}

function onKeyDown(event: KeyboardEvent) {
  if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
    event.preventDefault()
    submit()
  }
}
</script>

<template>
  <Popover.Popover v-model:open="open">
    <Popover.PopoverTrigger as-child>
      <UiActionButton
        :tooltip="i18n.t('spaces.http.action.importCurl')"
        :aria-label="i18n.t('spaces.http.action.importCurl')"
        :disabled="disabled"
      >
        <Terminal class="size-4" />
      </UiActionButton>
    </Popover.PopoverTrigger>
    <Popover.PopoverContent
      align="end"
      class="w-96 space-y-2 p-3"
      @close-auto-focus="(e) => e.preventDefault()"
    >
      <div class="space-y-1">
        <UiText
          as="div"
          variant="xs"
          weight="medium"
        >
          {{ i18n.t("spaces.http.action.importCurl") }}
        </UiText>
        <UiText
          as="p"
          variant="xs"
          muted
        >
          {{ i18n.t("spaces.http.import.curlHint") }}
        </UiText>
      </div>
      <Textarea
        v-model="command"
        :disabled="disabled"
        :placeholder="i18n.t('spaces.http.import.curlPlaceholder')"
        rows="5"
        class="scrollbar max-h-40 min-h-24 resize-y font-mono text-xs leading-relaxed"
        @keydown="onKeyDown"
      />
      <div class="flex justify-end gap-2">
        <Button
          variant="outline"
          size="sm"
          :disabled="disabled"
          @click="open = false"
        >
          {{ i18n.t("button.cancel") }}
        </Button>
        <Button
          size="sm"
          :disabled="!command.trim() || disabled"
          @click="submit"
        >
          {{ i18n.t("spaces.http.import.curlApply") }}
        </Button>
      </div>
    </Popover.PopoverContent>
  </Popover.Popover>
</template>
