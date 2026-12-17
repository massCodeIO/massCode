<script setup lang="ts">
import { Badge } from '@/components/ui/shadcn/badge'
import { Button } from '@/components/ui/shadcn/button'
import { useCopyToClipboard } from '@/composables'
import { i18n } from '@/electron'
import { decodeJwt, SAMPLE_JWT } from './jwt'

const token = ref('')
const copy = useCopyToClipboard()

const title = computed(() => i18n.t('devtools:crypto.jwtDecoder.label'))
const description = computed(() =>
  i18n.t('devtools:crypto.jwtDecoder.description'),
)

const decodedResult = computed(() => {
  if (!token.value.trim())
    return null

  return decodeJwt(token.value)
})

const decoded = computed(() =>
  decodedResult.value?.ok ? decodedResult.value.data : null,
)

const errorMessage = computed(() => {
  if (!decodedResult.value || decodedResult.value.ok)
    return ''

  return i18n.t(`devtools:crypto.jwtDecoder.errors.${decodedResult.value.error}`)
})

const statusVariant = computed(() => {
  if (!decoded.value)
    return 'secondary' as const

  switch (decoded.value.status) {
    case 'expired':
      return 'destructive' as const
    case 'valid':
      return 'default' as const
    case 'notYetValid':
    case 'noExpiry':
    default:
      return 'secondary' as const
  }
})

function loadSample() {
  token.value = SAMPLE_JWT
}
</script>

<template>
  <div class="space-y-6">
    <UiHeading
      :title="title"
      :description="description"
    />

    <div class="space-y-2">
      <div class="flex items-center justify-between gap-2">
        <UiHeading
          :title="i18n.t('devtools:form.input')"
          :level="3"
          class="mb-0"
        />
        <Button
          variant="outline"
          size="sm"
          @click="loadSample"
        >
          {{ i18n.t('devtools:crypto.jwtDecoder.sample') }}
        </Button>
      </div>
      <UiInput
        v-model="token"
        type="textarea"
        :rows="4"
        :placeholder="i18n.t('devtools:crypto.jwtDecoder.placeholder')"
        :error="errorMessage"
        class="font-mono text-xs"
        clearable
      />
    </div>

    <div
      v-if="decoded"
      class="space-y-6"
    >
      <div class="flex flex-wrap items-center gap-2">
        <Badge :variant="statusVariant">
          {{ i18n.t(`devtools:crypto.jwtDecoder.status.${decoded.status}`) }}
        </Badge>
        <Badge
          v-if="decoded.algorithm"
          variant="outline"
          class="font-mono"
        >
          {{ i18n.t('devtools:crypto.jwtDecoder.algorithm') }}: {{ decoded.algorithm }}
        </Badge>
        <Badge
          v-if="decoded.type"
          variant="outline"
          class="font-mono"
        >
          {{ i18n.t('devtools:crypto.jwtDecoder.type') }}: {{ decoded.type }}
        </Badge>
      </div>

      <div
        v-if="decoded.timestamps.length > 0"
        class="space-y-2"
      >
        <UiHeading
          :title="i18n.t('devtools:crypto.jwtDecoder.timestamps.title')"
          :level="3"
        />
        <div class="border-border overflow-x-auto rounded-lg border">
          <table class="w-full text-left text-xs">
            <thead class="bg-muted/60 border-border border-b">
              <tr>
                <th class="px-3 py-2 font-medium">
                  {{ i18n.t('devtools:crypto.jwtDecoder.timestamps.claim') }}
                </th>
                <th class="px-3 py-2 font-medium">
                  {{ i18n.t('devtools:crypto.jwtDecoder.timestamps.local') }}
                </th>
                <th class="px-3 py-2 font-medium">
                  {{ i18n.t('devtools:crypto.jwtDecoder.timestamps.utc') }}
                </th>
                <th class="px-3 py-2 font-medium">
                  {{ i18n.t('devtools:crypto.jwtDecoder.timestamps.relative') }}
                </th>
              </tr>
            </thead>
            <tbody class="divide-border divide-y font-mono">
              <tr
                v-for="item in decoded.timestamps"
                :key="item.key"
              >
                <td class="px-3 py-2 font-sans font-medium">
                  {{ i18n.t(`devtools:crypto.jwtDecoder.timestamps.${item.key}`) }}
                </td>
                <td class="px-3 py-2 whitespace-nowrap">
                  {{ item.local }}
                </td>
                <td class="text-muted-foreground px-3 py-2 whitespace-nowrap">
                  {{ item.utc }}
                </td>
                <td class="px-3 py-2 whitespace-nowrap">
                  {{ item.relative }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div class="grid gap-4 md:grid-cols-2">
        <div class="space-y-2">
          <div class="flex items-center justify-between gap-2">
            <UiHeading
              :title="i18n.t('devtools:crypto.jwtDecoder.header')"
              :level="3"
              class="mb-0"
            />
            <Button
              variant="outline"
              size="sm"
              @click="copy(decoded.headerJson)"
            >
              {{ i18n.t('button.copy') }}
            </Button>
          </div>
          <pre class="bg-muted/40 border-border scrollbar max-h-80 overflow-auto rounded-lg border p-3 font-mono text-xs leading-relaxed">{{ decoded.headerJson }}</pre>
        </div>

        <div class="space-y-2">
          <div class="flex items-center justify-between gap-2">
            <UiHeading
              :title="i18n.t('devtools:crypto.jwtDecoder.payload')"
              :level="3"
              class="mb-0"
            />
            <Button
              variant="outline"
              size="sm"
              @click="copy(decoded.payloadJson)"
            >
              {{ i18n.t('button.copy') }}
            </Button>
          </div>
          <pre class="bg-muted/40 border-border scrollbar max-h-80 overflow-auto rounded-lg border p-3 font-mono text-xs leading-relaxed">{{ decoded.payloadJson }}</pre>
        </div>
      </div>

      <div class="space-y-2">
        <div class="flex items-center justify-between gap-2">
          <UiHeading
            :title="i18n.t('devtools:crypto.jwtDecoder.signature')"
            :level="3"
            class="mb-0"
          />
          <Button
            variant="outline"
            size="sm"
            @click="copy(decoded.signature)"
          >
            {{ i18n.t('button.copy') }}
          </Button>
        </div>
        <pre class="bg-muted/40 border-border overflow-x-auto rounded-lg border p-3 font-mono text-xs break-all">{{ decoded.signature }}</pre>
        <UiText
          as="p"
          variant="xs"
          muted
        >
          {{ i18n.t('devtools:crypto.jwtDecoder.noVerificationNote') }}
        </UiText>
      </div>
    </div>

    <UiText
      v-else-if="!token.trim()"
      as="div"
      muted
      class="py-8 text-center"
    >
      {{ i18n.t('devtools:crypto.jwtDecoder.empty') }}
    </UiText>
  </div>
</template>
