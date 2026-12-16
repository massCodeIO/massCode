<script setup lang="ts">
import type { HttpAwsSigV4Config } from '~/main/types/http'
import { Input } from '@/components/ui/shadcn/input'
import { i18n } from '@/electron'

const model = defineModel<HttpAwsSigV4Config>({ required: true })

function updateField<K extends keyof HttpAwsSigV4Config>(
  key: K,
  value: HttpAwsSigV4Config[K],
) {
  model.value = {
    ...model.value,
    [key]: value,
  }
}
</script>

<template>
  <div class="flex flex-col gap-3">
    <div class="grid gap-3 sm:grid-cols-2">
      <div class="flex flex-col gap-1">
        <UiText
          variant="xs"
          muted
        >
          {{ i18n.t("spaces.http.editor.auth.awsSigV4.accessKeyId") }}
        </UiText>
        <Input
          :model-value="model.accessKeyId"
          class="font-mono"
          :aria-label="i18n.t('spaces.http.editor.auth.awsSigV4.accessKeyId')"
          :placeholder="i18n.t('spaces.http.editor.auth.awsSigV4.accessKeyIdPlaceholder')"
          @update:model-value="updateField('accessKeyId', String($event))"
        />
      </div>

      <div class="flex flex-col gap-1">
        <UiText
          variant="xs"
          muted
        >
          {{ i18n.t("spaces.http.editor.auth.awsSigV4.secretAccessKey") }}
        </UiText>
        <Input
          :model-value="model.secretAccessKey"
          type="password"
          class="font-mono"
          :aria-label="i18n.t('spaces.http.editor.auth.awsSigV4.secretAccessKey')"
          :placeholder="i18n.t('spaces.http.editor.auth.awsSigV4.secretAccessKeyPlaceholder')"
          @update:model-value="updateField('secretAccessKey', String($event))"
        />
      </div>
    </div>

    <div class="grid gap-3 sm:grid-cols-2">
      <div class="flex flex-col gap-1">
        <UiText
          variant="xs"
          muted
        >
          {{ i18n.t("spaces.http.editor.auth.awsSigV4.region") }}
        </UiText>
        <Input
          :model-value="model.region"
          class="font-mono"
          :aria-label="i18n.t('spaces.http.editor.auth.awsSigV4.region')"
          :placeholder="i18n.t('spaces.http.editor.auth.awsSigV4.regionPlaceholder')"
          @update:model-value="updateField('region', String($event))"
        />
      </div>

      <div class="flex flex-col gap-1">
        <UiText
          variant="xs"
          muted
        >
          {{ i18n.t("spaces.http.editor.auth.awsSigV4.service") }}
        </UiText>
        <Input
          :model-value="model.service"
          class="font-mono"
          :aria-label="i18n.t('spaces.http.editor.auth.awsSigV4.service')"
          :placeholder="i18n.t('spaces.http.editor.auth.awsSigV4.servicePlaceholder')"
          @update:model-value="updateField('service', String($event))"
        />
      </div>
    </div>

    <div class="flex flex-col gap-1">
      <UiText
        variant="xs"
        muted
      >
        {{ i18n.t("spaces.http.editor.auth.awsSigV4.sessionToken") }}
      </UiText>
      <Input
        :model-value="model.sessionToken ?? ''"
        type="password"
        class="font-mono"
        :aria-label="i18n.t('spaces.http.editor.auth.awsSigV4.sessionToken')"
        :placeholder="i18n.t('spaces.http.editor.auth.awsSigV4.sessionTokenPlaceholder')"
        @update:model-value="updateField('sessionToken', String($event))"
      />
    </div>
  </div>
</template>
