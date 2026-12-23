<script setup lang="ts">
import { Button } from '@/components/ui/shadcn/button'
import * as Dialog from '@/components/ui/shadcn/dialog'
import { i18n, ipc, store } from '@/electron'
import { ArrowUpRight, Check } from 'lucide-vue-next'
import { IOS_APP_STORE_URL, IOS_COMPANION_ANNOUNCEMENT_KEY } from './constants'

const open = defineModel<boolean>('open', { default: false })

const highlights = computed(() => [
  i18n.t('messages:announcements.iosCompanion.points.sync'),
  i18n.t('messages:announcements.iosCompanion.points.pricing'),
  i18n.t('messages:announcements.iosCompanion.points.desktop'),
])

function markSeen() {
  store.app.set(IOS_COMPANION_ANNOUNCEMENT_KEY, true)
}

function handleOpenChange(nextOpen: boolean) {
  if (!nextOpen) {
    markSeen()
  }
  open.value = nextOpen
}

function dismiss() {
  markSeen()
  open.value = false
}

async function openAppStore() {
  markSeen()
  open.value = false
  try {
    await ipc.invoke('system:open-external', IOS_APP_STORE_URL)
  }
  catch (error) {
    console.error('Failed to open App Store link', error)
  }
}
</script>

<template>
  <Dialog.Dialog
    :open="open"
    @update:open="handleOpenChange"
  >
    <Dialog.DialogContent
      class="sm:max-w-[480px]"
      @open-auto-focus="(e) => e.preventDefault()"
      @close-auto-focus="(e) => e.preventDefault()"
    >
      <Dialog.DialogHeader class="space-y-1.5 pr-6">
        <Dialog.DialogTitle class="text-base font-semibold">
          {{ i18n.t('messages:announcements.iosCompanion.title') }}
        </Dialog.DialogTitle>
        <Dialog.DialogDescription class="text-sm leading-5">
          {{ i18n.t('messages:announcements.iosCompanion.description') }}
        </Dialog.DialogDescription>
      </Dialog.DialogHeader>

      <div class="border-border bg-muted/30 flex flex-col items-start gap-4 rounded-lg border p-4 sm:flex-row sm:items-center">
        <IosCompanionQr :size="112" />

        <div class="min-w-0 flex-1 space-y-2">
          <div
            v-for="point in highlights"
            :key="point"
            class="flex items-start gap-2"
          >
            <Check
              class="text-muted-foreground mt-0.5 h-3.5 w-3.5 shrink-0"
              aria-hidden="true"
            />
            <UiText
              variant="xs"
              class="leading-4"
            >
              {{ point }}
            </UiText>
          </div>

          <UiText
            variant="caption"
            muted
            class="block pt-1"
          >
            {{ i18n.t('messages:announcements.iosCompanion.euNote') }}
          </UiText>
        </div>
      </div>

      <Dialog.DialogFooter class="gap-2">
        <Button
          variant="outline"
          @click="dismiss"
        >
          {{ i18n.t('messages:announcements.iosCompanion.actions.dismiss') }}
        </Button>
        <Button
          variant="default"
          class="gap-1.5"
          @click="openAppStore"
        >
          {{ i18n.t('messages:announcements.iosCompanion.actions.openAppStore') }}
          <ArrowUpRight
            class="h-4 w-4"
            aria-hidden="true"
          />
        </Button>
      </Dialog.DialogFooter>
    </Dialog.DialogContent>
  </Dialog.Dialog>
</template>
