<script setup lang="ts">
import type {
  HttpAuth,
  HttpAuthType,
  HttpAwsSigV4Config,
  HttpOAuth2Config,
} from '~/main/types/http'
import { Input } from '@/components/ui/shadcn/input'
import * as Select from '@/components/ui/shadcn/select'
import { useHttpFolders } from '@/composables/spaces/http/useHttpFolders'
import { flattenFolderTree } from '@/composables/spaces/http/useHttpFolderTree'
import { i18n } from '@/electron'
import {
  createDefaultHttpAwsSigV4Config,
  createDefaultHttpOAuth2Config,
} from '~/shared/httpAuth'
import { httpFolderChain, readHttpCollection } from '~/shared/httpCollection'

const props = withDefaults(
  defineProps<{
    allowInherit?: boolean
    parentId?: number | null
    requestId?: number | null
    folderId?: number | null
  }>(),
  {
    allowInherit: true,
    requestId: null,
    folderId: null,
  },
)

const draft = defineModel<{
  auth: HttpAuth
}>({ required: true })

const AUTH_TYPES: { value: HttpAuthType, labelKey: string }[] = [
  { value: 'none', labelKey: 'spaces.http.editor.auth.typeNone' },
  { value: 'bearer', labelKey: 'spaces.http.editor.auth.typeBearer' },
  { value: 'apikey', labelKey: 'spaces.http.editor.auth.typeApiKey' },
  { value: 'basic', labelKey: 'spaces.http.editor.auth.typeBasic' },
  { value: 'oauth2', labelKey: 'spaces.http.editor.auth.typeOAuth2' },
  { value: 'awssigv4', labelKey: 'spaces.http.editor.auth.typeAwsSigV4' },
]

const authTypes = computed(() =>
  props.allowInherit
    ? [
        {
          value: 'inherit' as const,
          labelKey: 'spaces.http.editor.auth.typeInherit',
        },
        ...AUTH_TYPES,
      ]
    : AUTH_TYPES,
)

const { folders } = useHttpFolders()
const inheritedAuth = computed(() => {
  if (draft.value.auth.type !== 'inherit')
    return ''
  try {
    const chain = httpFolderChain(
      flattenFolderTree(folders.value),
      props.parentId,
    )
    let source: { name: string, type: HttpAuthType } | undefined
    for (const folder of chain) {
      const config = readHttpCollection(folder)
      if (config && config.auth.type !== 'inherit')
        source = { name: folder.name, type: config.auth.type }
    }
    if (!source || source.type === 'none')
      return i18n.t('spaces.http.editor.auth.inheritedNone')
    const type = AUTH_TYPES.find(item => item.value === source.type)!
    return i18n.t('spaces.http.editor.auth.inheritedFrom', {
      type: i18n.t(type.labelKey),
      name: source.name,
      interpolation: { escapeValue: false },
    })
  }
  catch {
    return i18n.t('spaces.http.editor.auth.inheritedUnavailable')
  }
})

const authType = computed({
  get: () => draft.value.auth.type,
  set: (value) => {
    if (value === 'oauth2') {
      draft.value.auth = {
        ...draft.value.auth,
        type: value,
        oauth2: draft.value.auth.oauth2
          ? { ...draft.value.auth.oauth2 }
          : createDefaultHttpOAuth2Config(),
      }
      return
    }
    if (value === 'awssigv4') {
      draft.value.auth = {
        ...draft.value.auth,
        type: value,
        awsSigV4: draft.value.auth.awsSigV4
          ? { ...draft.value.auth.awsSigV4 }
          : createDefaultHttpAwsSigV4Config(),
      }
      return
    }
    draft.value.auth = { ...draft.value.auth, type: value }
  },
})

const oauth2Config = computed<HttpOAuth2Config>({
  get: () => draft.value.auth.oauth2 ?? createDefaultHttpOAuth2Config(),
  set: (value) => {
    draft.value.auth = {
      ...draft.value.auth,
      type: 'oauth2',
      oauth2: value,
    }
  },
})

const awsSigV4Config = computed<HttpAwsSigV4Config>({
  get: () => draft.value.auth.awsSigV4 ?? createDefaultHttpAwsSigV4Config(),
  set: (value) => {
    draft.value.auth = {
      ...draft.value.auth,
      type: 'awssigv4',
      awsSigV4: value,
    }
  },
})
</script>

<template>
  <div class="flex flex-col gap-3">
    <div class="flex items-center">
      <Select.Select v-model="authType">
        <Select.SelectTrigger class="w-48">
          <Select.SelectValue />
        </Select.SelectTrigger>
        <Select.SelectContent>
          <Select.SelectItem
            v-for="t in authTypes"
            :key="t.value"
            :value="t.value"
          >
            {{ i18n.t(t.labelKey) }}
          </Select.SelectItem>
        </Select.SelectContent>
      </Select.Select>
    </div>

    <UiText
      v-if="authType === 'inherit'"
      as="p"
      variant="xs"
      muted
    >
      {{ inheritedAuth }}
    </UiText>
    <UiText
      v-if="authType === 'oauth2'"
      class="text-muted-foreground text-xs"
    >
      {{ i18n.t("spaces.http.editor.auth.oauth2.vaultHint") }}
    </UiText>
    <UiText
      v-else-if="authType === 'awssigv4'"
      class="text-muted-foreground text-xs"
    >
      {{ i18n.t("spaces.http.editor.auth.awsSigV4.vaultHint") }}
    </UiText>
    <UiText
      v-else-if="authType !== 'none' && authType !== 'inherit'"
      class="text-muted-foreground text-xs"
    >
      {{ i18n.t("spaces.http.editor.auth.plainTextHint") }}
    </UiText>

    <div
      v-if="authType === 'bearer'"
      class="flex flex-col gap-1"
    >
      <UiText class="text-muted-foreground text-xs">
        {{ i18n.t("spaces.http.editor.auth.token") }}
      </UiText>
      <Input
        v-model="draft.auth.token"
        class="font-mono"
        :placeholder="i18n.t('spaces.http.editor.auth.tokenPlaceholder')"
      />
    </div>

    <div
      v-else-if="authType === 'apikey'"
      class="flex flex-col gap-3"
    >
      <Input
        v-model="draft.auth.key"
        :placeholder="i18n.t('spaces.http.editor.keyValue.key')"
      />
      <Input
        v-model="draft.auth.value"
        type="password"
        :placeholder="i18n.t('spaces.http.editor.keyValue.value')"
      />
      <Select.Select
        :model-value="draft.auth.in ?? 'header'"
        @update:model-value="draft.auth.in = $event as 'header' | 'query'"
      >
        <Select.SelectTrigger class="w-48">
          <Select.SelectValue />
        </Select.SelectTrigger>
        <Select.SelectContent>
          <Select.SelectItem value="header">
            {{ i18n.t("spaces.http.editor.auth.apiKeyHeader") }}
          </Select.SelectItem>
          <Select.SelectItem value="query">
            {{ i18n.t("spaces.http.editor.auth.apiKeyQuery") }}
          </Select.SelectItem>
        </Select.SelectContent>
      </Select.Select>
    </div>
    <div
      v-else-if="authType === 'basic'"
      class="flex flex-col gap-3"
    >
      <div class="flex flex-col gap-1">
        <UiText class="text-muted-foreground text-xs">
          {{ i18n.t("spaces.http.editor.auth.username") }}
        </UiText>
        <Input
          v-model="draft.auth.username"
          class="font-mono"
          :placeholder="i18n.t('spaces.http.editor.auth.usernamePlaceholder')"
        />
      </div>
      <div class="flex flex-col gap-1">
        <UiText class="text-muted-foreground text-xs">
          {{ i18n.t("spaces.http.editor.auth.password") }}
        </UiText>
        <Input
          v-model="draft.auth.password"
          type="password"
          class="font-mono"
          :placeholder="i18n.t('spaces.http.editor.auth.passwordPlaceholder')"
        />
      </div>
    </div>
    <HttpRequestAuthOAuth2
      v-else-if="authType === 'oauth2'"
      v-model="oauth2Config"
      :request-id="requestId"
      :folder-id="folderId"
    />
    <HttpRequestAuthAwsSigV4
      v-else-if="authType === 'awssigv4'"
      v-model="awsSigV4Config"
    />
  </div>
</template>
