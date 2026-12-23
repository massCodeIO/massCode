<script setup lang="ts">
import type { NativeBridgeResult } from '@/composables/ai/nativeBridges'
import type { ICloudSyncStatus } from '~/main/types/ipc'
import { IOS_APP_STORE_URL } from '@/components/ios-companion/constants'
import { Badge } from '@/components/ui/shadcn/badge'
import { Button } from '@/components/ui/shadcn/button'
import { useDialog, useSonner } from '@/composables'
import { i18n, ipc } from '@/electron'
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Cloud,
  LoaderCircle,
  RefreshCw,
} from 'lucide-vue-next'

interface Props {
  isMovingVault: boolean
  vaultPath: string
  moveToPath: (targetPath: string) => Promise<NativeBridgeResult>
}

const props = defineProps<Props>()
const IOS_SETUP_GUIDE_URL = 'https://masscode.io/documentation/ios?ref=masscode-app'

const { confirm } = useDialog()
const { sonner } = useSonner()

const icloudStatus = ref<ICloudSyncStatus | null>(null)
const isCheckingStatus = ref(false)

function getTargetFolderName(targetPath: string): string {
  const parts = targetPath.split(/[\\/]/).filter(Boolean)
  return parts[parts.length - 1] || 'vault'
}

async function refreshICloudStatus(manual = false) {
  isCheckingStatus.value = true
  try {
    const status = await ipc.invoke<undefined, ICloudSyncStatus>(
      'system:get-icloud-sync-status',
      undefined,
    )
    icloudStatus.value = status?.supported ? status : null

    if (manual && status?.supported) {
      sonner({
        message: i18n.t(
          status.containerExists
            ? 'preferences:storage.iosCompanion.sync.containerFound'
            : 'preferences:storage.iosCompanion.sync.containerStillMissing',
        ),
        type: status.containerExists ? 'success' : 'warning',
      })
    }
  }
  catch {
    icloudStatus.value = null
  }
  finally {
    isCheckingStatus.value = false
  }
}

watch(
  () => props.vaultPath,
  () => {
    void refreshICloudStatus()
  },
  { immediate: true },
)

async function openExternalSafely(url: string) {
  try {
    await ipc.invoke('system:open-external', url)
  }
  catch (error) {
    console.error('Failed to open external URL', error)
  }
}

function openAppStore() {
  void openExternalSafely(IOS_APP_STORE_URL)
}

function openSetupGuide() {
  void openExternalSafely(IOS_SETUP_GUIDE_URL)
}

async function moveToICloudForIos() {
  const targetPath = icloudStatus.value?.suggestedTargetPath
  if (!targetPath || !icloudStatus.value?.containerExists || props.isMovingVault) {
    return
  }

  const folder = getTargetFolderName(targetPath)
  const isConfirmed = await confirm({
    title: i18n.t('preferences:storage.iosCompanion.sync.moveConfirmTitle'),
    content: i18n.t('preferences:storage.iosCompanion.sync.moveConfirmContent', {
      folder,
    }),
  })

  if (!isConfirmed) {
    return
  }

  await props.moveToPath(targetPath)
}
</script>

<template>
  <UiMenuFormSection :label="i18n.t('preferences:storage.iosCompanion.label')">
    <UiMenuFormItem :label="i18n.t('preferences:storage.iosCompanion.app.label')">
      <div class="flex flex-wrap items-start gap-4">
        <IosCompanionQr :size="96" />

        <div class="min-w-[220px] flex-1 space-y-2">
          <UiText
            variant="sm"
            class="block leading-5"
          >
            {{ i18n.t('preferences:storage.iosCompanion.app.description') }}
          </UiText>

          <UiText
            variant="caption"
            muted
            class="block"
          >
            {{ i18n.t('preferences:storage.iosCompanion.app.euNote') }}
          </UiText>

          <div class="flex flex-wrap items-center gap-2 pt-1">
            <Button
              variant="outline"
              size="sm"
              class="gap-1.5"
              @click="openAppStore"
            >
              {{ i18n.t('preferences:storage.iosCompanion.app.openAppStore') }}
              <ArrowUpRight
                class="h-3.5 w-3.5"
                aria-hidden="true"
              />
            </Button>

            <Button
              variant="link"
              size="sm"
              class="text-muted-foreground hover:text-foreground gap-1 px-2 font-normal"
              @click="openSetupGuide"
            >
              {{ i18n.t('preferences:storage.iosCompanion.app.setupGuide') }}
              <ArrowUpRight
                class="h-3 w-3 opacity-60"
                aria-hidden="true"
              />
            </Button>
          </div>
        </div>
      </div>
    </UiMenuFormItem>

    <UiMenuFormItem
      v-if="icloudStatus"
      :label="i18n.t('preferences:storage.iosCompanion.sync.label')"
    >
      <div
        v-if="icloudStatus.vaultLocation === 'icloud-container'"
        class="flex flex-wrap items-center gap-2"
      >
        <Badge
          variant="secondary"
          class="gap-1.5"
        >
          <CheckCircle2
            class="h-3.5 w-3.5"
            aria-hidden="true"
          />
          {{ i18n.t('preferences:storage.iosCompanion.sync.readyBadge') }}
        </Badge>
      </div>

      <div
        v-else-if="icloudStatus.containerExists"
        class="flex flex-wrap items-center gap-2"
      >
        <Badge
          v-if="icloudStatus.vaultLocation === 'icloud-custom'"
          variant="outline"
          class="gap-1.5"
        >
          <AlertTriangle
            class="h-3.5 w-3.5"
            aria-hidden="true"
          />
          {{ i18n.t('preferences:storage.iosCompanion.sync.customIcloudBadge') }}
        </Badge>

        <Button
          variant="outline"
          size="sm"
          class="gap-1.5"
          :disabled="props.isMovingVault"
          @click="moveToICloudForIos"
        >
          <LoaderCircle
            v-if="props.isMovingVault"
            class="h-3.5 w-3.5 animate-spin"
            aria-hidden="true"
          />
          <Cloud
            v-else
            class="h-3.5 w-3.5"
            aria-hidden="true"
          />
          {{
            props.isMovingVault
              ? i18n.t('preferences:storage.movingVault')
              : i18n.t('preferences:storage.iosCompanion.sync.moveAction')
          }}
        </Button>
      </div>

      <div
        v-else
        class="flex flex-wrap items-center gap-2"
      >
        <Badge
          v-if="icloudStatus.vaultLocation === 'icloud-custom'"
          variant="outline"
          class="gap-1.5"
        >
          <AlertTriangle
            class="h-3.5 w-3.5"
            aria-hidden="true"
          />
          {{ i18n.t('preferences:storage.iosCompanion.sync.customIcloudBadge') }}
        </Badge>

        <Button
          variant="outline"
          size="sm"
          class="gap-1.5"
          :disabled="isCheckingStatus"
          @click="refreshICloudStatus(true)"
        >
          <RefreshCw
            class="h-3.5 w-3.5"
            :class="isCheckingStatus && 'animate-spin'"
            aria-hidden="true"
          />
          {{ i18n.t('preferences:storage.iosCompanion.sync.checkAgain') }}
        </Button>
      </div>

      <template #description>
        <UiText
          v-if="icloudStatus.vaultLocation === 'icloud-container'"
          variant="caption"
          muted
          class="block"
        >
          {{ i18n.t('preferences:storage.iosCompanion.sync.readyDescription') }}
        </UiText>
        <div
          v-else-if="icloudStatus.vaultLocation === 'icloud-custom'"
          class="space-y-1"
        >
          <UiText
            variant="caption"
            muted
            class="block"
          >
            {{ i18n.t('preferences:storage.iosCompanion.sync.customIcloudWarning') }}
          </UiText>
          <UiText
            variant="caption"
            muted
            class="block"
          >
            {{
              icloudStatus.containerExists
                ? i18n.t('preferences:storage.iosCompanion.sync.keepDownloadedTip')
                : i18n.t('preferences:storage.iosCompanion.sync.containerMissing')
            }}
          </UiText>
        </div>
        <UiText
          v-else
          variant="caption"
          muted
          class="block"
        >
          {{
            icloudStatus.containerExists
              ? i18n.t('preferences:storage.iosCompanion.sync.otherDescription')
              : i18n.t('preferences:storage.iosCompanion.sync.containerMissing')
          }}
        </UiText>
      </template>
    </UiMenuFormItem>
  </UiMenuFormSection>
</template>
