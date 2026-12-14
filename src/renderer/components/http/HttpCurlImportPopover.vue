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
  import: [
    command: string,
    callbacks: { onError: (message: string) => void, onSuccess: () => void },
  ]
}>()

const open = ref(false)
const command = ref('')
const errorMessage = ref('')
const contentRoot = ref<HTMLElement>()

watch(open, async (isOpen) => {
  if (!isOpen)
    return
  errorMessage.value = ''
  await nextTick()
  contentRoot.value?.querySelector('textarea')?.focus()
})

watch(command, () => {
  if (errorMessage.value)
    errorMessage.value = ''
})

function cancel() {
  command.value = ''
  errorMessage.value = ''
  open.value = false
}

function submit() {
  const value = command.value.trim()
  if (!value || props.disabled)
    return
  emit('import', value, {
    onError: (message: string) => {
      errorMessage.value = message
    },
    onSuccess: () => {
      command.value = ''
      errorMessage.value = ''
      open.value = false
    },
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
      class="w-96 p-3"
      @close-auto-focus="(e) => e.preventDefault()"
    >
      <div
        ref="contentRoot"
        class="space-y-2"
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
        <UiText
          v-if="errorMessage"
          as="p"
          variant="xs"
          class="text-destructive"
        >
          {{ errorMessage }}
        </UiText>
        <div class="flex justify-end gap-2">
          <Button
            variant="outline"
            size="sm"
            @click="cancel"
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
      </div>
    </Popover.PopoverContent>
  </Popover.Popover>
</template>
