<script setup lang="ts">
import type {
  HttpOAuth2ClientAuth,
  HttpOAuth2Config,
  HttpOAuth2GrantType,
} from '~/main/types/http'
import { Button } from '@/components/ui/shadcn/button'
import { FieldError } from '@/components/ui/shadcn/field'
import { Input } from '@/components/ui/shadcn/input'
import * as Select from '@/components/ui/shadcn/select'
import { useHttpEnvironments } from '@/composables/spaces/http/useHttpEnvironments'
import { useHttpOAuth2 } from '@/composables/spaces/http/useHttpOAuth2'
import { useHttpSession } from '@/composables/spaces/http/useHttpSession'
import { i18n } from '@/electron'
import {
  DEFAULT_OAUTH2_DEEPLINK_REDIRECT_URI,
  DEFAULT_OAUTH2_HEADER_PREFIX,
  DEFAULT_OAUTH2_TOKEN_VARIABLE,
  isValidOAuth2TokenVariable,
  normalizeOAuth2TokenVariable,
} from '~/shared/httpAuth'

const props = defineProps<{
  requestId?: number | null
  folderId?: number | null
}>()

const model = defineModel<HttpOAuth2Config>({ required: true })

const { activeEnvironmentId } = useHttpEnvironments()
const { sessionNames } = useHttpSession()
const {
  isFetching,
  status,
  lastError,
  clearError,
  refreshStatus,
  fetchToken,
  refreshToken,
  cancelFetch,
  clearToken,
} = useHttpOAuth2()

const isPkce = computed(
  () => model.value.grantType === 'authorization_code_pkce',
)
const tokenVariableValid = computed(() =>
  isValidOAuth2TokenVariable(model.value.tokenVariable),
)
const effectiveTokenVar = computed(() => {
  const raw = model.value.tokenVariable?.trim()
  if (raw && raw.includes('{{'))
    return status.value.tokenVariable || DEFAULT_OAUTH2_TOKEN_VARIABLE
  return normalizeOAuth2TokenVariable(model.value.tokenVariable)
})
const tokenVarReference = computed(() => `{{${effectiveTokenVar.value}}}`)
const canFetch = computed(() => {
  if (!model.value.tokenUrl?.trim())
    return false
  if (
    isPkce.value
    && (!model.value.authUrl?.trim() || !model.value.clientId?.trim())
  ) {
    return false
  }
  return true
})

function updateField<K extends keyof HttpOAuth2Config>(
  key: K,
  value: HttpOAuth2Config[K],
) {
  model.value = {
    ...model.value,
    [key]: value,
  }
}

function setDeepLinkRedirectUri() {
  updateField('redirectUri', DEFAULT_OAUTH2_DEEPLINK_REDIRECT_URI)
}

function handleFetch() {
  fetchToken(model.value, {
    requestId: props.requestId,
    folderId: props.folderId,
  })
}

function handleRefresh() {
  refreshToken(model.value, {
    requestId: props.requestId,
    folderId: props.folderId,
  })
}

function handleClear() {
  clearToken(model.value.tokenVariable, {
    requestId: props.requestId,
    folderId: props.folderId,
  })
}

watch(
  [() => props.requestId, () => props.folderId, activeEnvironmentId],
  () => {
    clearError()
  },
)

watch(
  [
    activeEnvironmentId,
    () => model.value.tokenVariable,
    () => props.requestId,
    () => props.folderId,
    sessionNames,
  ],
  () => {
    refreshStatus(model.value.tokenVariable, {
      requestId: props.requestId,
      folderId: props.folderId,
    })
  },
  { immediate: true },
)
</script>

<template>
  <div class="flex flex-col gap-3">
    <div class="grid gap-3 sm:grid-cols-2">
      <div class="flex flex-col gap-1">
        <UiText
          variant="xs"
          muted
        >
          {{ i18n.t("spaces.http.editor.auth.oauth2.grantType") }}
        </UiText>
        <Select.Select
          :model-value="model.grantType"
          @update:model-value="updateField('grantType', $event as HttpOAuth2GrantType)"
        >
          <Select.SelectTrigger
            class="w-full"
            :aria-label="i18n.t('spaces.http.editor.auth.oauth2.grantType')"
          >
            <Select.SelectValue />
          </Select.SelectTrigger>
          <Select.SelectContent>
            <Select.SelectItem value="client_credentials">
              {{ i18n.t("spaces.http.editor.auth.oauth2.grantClientCredentials") }}
            </Select.SelectItem>
            <Select.SelectItem value="authorization_code_pkce">
              {{ i18n.t("spaces.http.editor.auth.oauth2.grantPkce") }}
            </Select.SelectItem>
          </Select.SelectContent>
        </Select.Select>
      </div>

      <div class="flex flex-col gap-1">
        <UiText
          variant="xs"
          muted
        >
          {{ i18n.t("spaces.http.editor.auth.oauth2.scope") }}
        </UiText>
        <Input
          :model-value="model.scope ?? ''"
          class="font-mono"
          :placeholder="i18n.t('spaces.http.editor.auth.oauth2.scopePlaceholder')"
          @update:model-value="updateField('scope', String($event))"
        />
      </div>
    </div>

    <div
      v-if="isPkce"
      class="flex flex-col gap-1"
    >
      <UiText
        variant="xs"
        muted
      >
        {{ i18n.t("spaces.http.editor.auth.oauth2.authUrl") }}
      </UiText>
      <Input
        :model-value="model.authUrl ?? ''"
        class="font-mono"
        :placeholder="i18n.t('spaces.http.editor.auth.oauth2.authUrlPlaceholder')"
        @update:model-value="updateField('authUrl', String($event))"
      />
    </div>

    <div class="flex flex-col gap-1">
      <UiText
        variant="xs"
        muted
      >
        {{ i18n.t("spaces.http.editor.auth.oauth2.tokenUrl") }}
      </UiText>
      <Input
        :model-value="model.tokenUrl"
        class="font-mono"
        :placeholder="i18n.t('spaces.http.editor.auth.oauth2.tokenUrlPlaceholder')"
        @update:model-value="updateField('tokenUrl', String($event))"
      />
    </div>

    <div class="grid gap-3 sm:grid-cols-2">
      <div class="flex flex-col gap-1">
        <UiText
          variant="xs"
          muted
        >
          {{ i18n.t("spaces.http.editor.auth.oauth2.clientId") }}
        </UiText>
        <Input
          :model-value="model.clientId ?? ''"
          class="font-mono"
          :placeholder="i18n.t('spaces.http.editor.auth.oauth2.clientIdPlaceholder')"
          @update:model-value="updateField('clientId', String($event))"
        />
      </div>

      <div class="flex flex-col gap-1">
        <UiText
          variant="xs"
          muted
        >
          {{
            isPkce
              ? i18n.t("spaces.http.editor.auth.oauth2.clientSecretOptional")
              : i18n.t("spaces.http.editor.auth.oauth2.clientSecret")
          }}
        </UiText>
        <Input
          :model-value="model.clientSecret ?? ''"
          type="password"
          class="font-mono"
          :placeholder="i18n.t('spaces.http.editor.auth.oauth2.clientSecretPlaceholder')"
          @update:model-value="updateField('clientSecret', String($event))"
        />
      </div>
    </div>

    <div
      v-if="isPkce"
      class="flex flex-col gap-1.5"
    >
      <div class="flex items-center justify-between gap-2">
        <UiText
          variant="xs"
          muted
        >
          {{ i18n.t("spaces.http.editor.auth.oauth2.redirectUri") }}
        </UiText>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          class="h-6 px-2 text-xs"
          @click="setDeepLinkRedirectUri"
        >
          {{ i18n.t("spaces.http.editor.auth.oauth2.useDeepLink") }}
        </Button>
      </div>
      <Input
        :model-value="model.redirectUri ?? ''"
        class="font-mono"
        :placeholder="i18n.t('spaces.http.editor.auth.oauth2.redirectUriPlaceholder')"
        @update:model-value="updateField('redirectUri', String($event))"
      />
      <UiText
        as="p"
        variant="xs"
        muted
      >
        {{ i18n.t("spaces.http.editor.auth.oauth2.redirectUriHint") }}
      </UiText>
    </div>

    <UiDisclosure>
      <template #title>
        {{ i18n.t("spaces.http.editor.auth.oauth2.advanced") }}
      </template>

      <div class="grid gap-3 sm:grid-cols-2">
        <div class="flex flex-col gap-1">
          <UiText
            variant="xs"
            muted
          >
            {{ i18n.t("spaces.http.editor.auth.oauth2.clientAuth") }}
          </UiText>
          <Select.Select
            :model-value="model.clientAuth ?? 'body'"
            @update:model-value="updateField('clientAuth', $event as HttpOAuth2ClientAuth)"
          >
            <Select.SelectTrigger
              class="w-full"
              :aria-label="i18n.t('spaces.http.editor.auth.oauth2.clientAuth')"
            >
              <Select.SelectValue />
            </Select.SelectTrigger>
            <Select.SelectContent>
              <Select.SelectItem value="body">
                {{ i18n.t("spaces.http.editor.auth.oauth2.clientAuthBody") }}
              </Select.SelectItem>
              <Select.SelectItem value="header">
                {{ i18n.t("spaces.http.editor.auth.oauth2.clientAuthHeader") }}
              </Select.SelectItem>
            </Select.SelectContent>
          </Select.Select>
        </div>

        <div class="flex flex-col gap-1">
          <UiText
            variant="xs"
            muted
          >
            {{ i18n.t("spaces.http.editor.auth.oauth2.audience") }}
          </UiText>
          <Input
            :model-value="model.audience ?? ''"
            class="font-mono"
            :placeholder="i18n.t('spaces.http.editor.auth.oauth2.audiencePlaceholder')"
            @update:model-value="updateField('audience', String($event))"
          />
        </div>

        <div class="flex flex-col gap-1">
          <UiText
            variant="xs"
            muted
          >
            {{ i18n.t("spaces.http.editor.auth.oauth2.headerPrefix") }}
          </UiText>
          <Input
            :model-value="model.headerPrefix ?? ''"
            class="font-mono"
            :placeholder="DEFAULT_OAUTH2_HEADER_PREFIX"
            @update:model-value="updateField('headerPrefix', String($event))"
          />
        </div>

        <div class="flex flex-col gap-1">
          <UiText
            variant="xs"
            muted
          >
            {{ i18n.t("spaces.http.editor.auth.oauth2.tokenVariable") }}
          </UiText>
          <Input
            :model-value="model.tokenVariable ?? ''"
            :aria-invalid="!tokenVariableValid || undefined"
            class="font-mono"
            :placeholder="DEFAULT_OAUTH2_TOKEN_VARIABLE"
            @update:model-value="updateField('tokenVariable', String($event))"
          />
          <FieldError v-if="!tokenVariableValid">
            {{ i18n.t("spaces.http.editor.auth.oauth2.invalidTokenVariable") }}
          </FieldError>
        </div>
      </div>
    </UiDisclosure>

    <HttpRequestAuthOAuth2Status
      :grant-type="model.grantType"
      :token-var-reference="tokenVarReference"
      :can-fetch="canFetch"
      :can-refresh="Boolean(model.tokenUrl?.trim())"
      :is-fetching="isFetching"
      :status="status"
      :last-error="lastError"
      @fetch="handleFetch"
      @refresh="handleRefresh"
      @cancel="cancelFetch"
      @clear="handleClear"
    />
  </div>
</template>
