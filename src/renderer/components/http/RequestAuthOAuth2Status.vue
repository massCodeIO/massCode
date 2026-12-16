<script setup lang="ts">
import type { HttpOAuth2GrantType, HttpOAuth2TokenStatus } from '~/main/types/http'
import { Button } from '@/components/ui/shadcn/button'
import { i18n } from '@/electron'
import { useNow } from '@vueuse/core'
import { KeyRound, RefreshCw, Trash2, X } from 'lucide-vue-next'

const props = defineProps<{
  grantType: HttpOAuth2GrantType
  tokenVarReference: string
  canFetch: boolean
  canRefresh: boolean
  isFetching: boolean
  status: HttpOAuth2TokenStatus
  lastError: string | null
}>()

const emit = defineEmits<{
  fetch: []
  refresh: []
  cancel: []
  clear: []
}>()

const EXPIRY_BUFFER_MS = 30_000

const { now, pause, resume } = useNow({ interval: 1000, controls: true })

watch(
  () => Boolean(props.status.hasToken && props.status.expiresAt),
  (active) => {
    if (active)
      resume()
    else pause()
  },
  { immediate: true },
)

function formatDuration(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  if (hours > 0)
    return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`
  if (minutes > 0)
    return seconds > 0 ? `${minutes}m ${seconds}s` : `${minutes}m`
  return `${seconds}s`
}

const statusLabel = computed(() => {
  if (props.isFetching) {
    return i18n.t(
      props.grantType === 'authorization_code_pkce'
        ? 'spaces.http.editor.auth.oauth2.statusWaitingBrowser'
        : 'spaces.http.editor.auth.oauth2.statusRequesting',
    )
  }
  if (!props.status.hasToken)
    return i18n.t('spaces.http.editor.auth.oauth2.statusEmpty')
  if (props.status.expiresAt !== undefined) {
    const nowMs = now.value.getTime()
    if (props.status.expired || nowMs >= props.status.expiresAt - EXPIRY_BUFFER_MS)
      return i18n.t('spaces.http.editor.auth.oauth2.statusExpired')
    const remainingSec = Math.max(
      1,
      Math.ceil((props.status.expiresAt - nowMs) / 1000),
    )
    return i18n.t('spaces.http.editor.auth.oauth2.statusActiveExpiresDuration', {
      duration: formatDuration(remainingSec),
    })
  }
  if (props.status.expired)
    return i18n.t('spaces.http.editor.auth.oauth2.statusExpired')
  return i18n.t('spaces.http.editor.auth.oauth2.statusActive')
})
</script>

<template>
  <div class="bg-muted/30 flex flex-col gap-2.5 rounded-lg border p-3">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="flex min-w-0 flex-col gap-0.5">
        <UiText
          variant="xs"
          weight="medium"
        >
          {{ statusLabel }}
        </UiText>
        <UiText
          variant="xs"
          muted
          class="font-mono"
        >
          {{
            i18n.t("spaces.http.editor.auth.oauth2.sessionVariableHint", {
              variable: tokenVarReference,
              interpolation: { escapeValue: false },
            })
          }}
        </UiText>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <Button
          v-if="!isFetching"
          type="button"
          size="sm"
          :disabled="!canFetch"
          @click="emit('fetch')"
        >
          <KeyRound class="size-3.5" />
          {{ i18n.t("spaces.http.editor.auth.oauth2.getNewToken") }}
        </Button>
        <Button
          v-else
          type="button"
          variant="outline"
          size="sm"
          @click="emit('cancel')"
        >
          <X class="size-3.5" />
          {{ i18n.t("spaces.http.editor.auth.oauth2.cancel") }}
        </Button>

        <Button
          v-if="status.hasRefreshToken"
          type="button"
          variant="outline"
          size="sm"
          :disabled="isFetching || !canRefresh"
          @click="emit('refresh')"
        >
          <RefreshCw class="size-3.5" />
          {{ i18n.t("spaces.http.editor.auth.oauth2.refreshToken") }}
        </Button>

        <Button
          v-if="status.hasToken"
          type="button"
          variant="ghost"
          size="sm"
          :disabled="isFetching"
          @click="emit('clear')"
        >
          <Trash2 class="size-3.5" />
          {{ i18n.t("spaces.http.editor.auth.oauth2.clearToken") }}
        </Button>
      </div>
    </div>

    <UiAlert
      v-if="lastError"
      variant="error"
    >
      {{ lastError }}
    </UiAlert>
  </div>
</template>
