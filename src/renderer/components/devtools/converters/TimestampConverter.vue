<script setup lang="ts">
import type { TimestampUnitMode } from './timestamp'
import { Badge } from '@/components/ui/shadcn/badge'
import { Button } from '@/components/ui/shadcn/button'
import * as Select from '@/components/ui/shadcn/select'
import { useCopyToClipboard } from '@/composables'
import { i18n } from '@/electron'
import { Copy } from 'lucide-vue-next'
import { parseTimestampInput } from './timestamp'

const input = ref(String(Math.floor(Date.now() / 1000)))
const unitMode = ref<TimestampUnitMode>('auto')
const copy = useCopyToClipboard()

const title = computed(() =>
  i18n.t('devtools:converters.timestampConverter.label'),
)
const description = computed(() =>
  i18n.t('devtools:converters.timestampConverter.description'),
)

const parsedResult = computed(() => {
  if (!input.value.trim())
    return null

  return parseTimestampInput(input.value, unitMode.value)
})

const parsed = computed(() =>
  parsedResult.value?.ok ? parsedResult.value.data : null,
)

const errorMessage = computed(() => {
  if (!parsedResult.value || parsedResult.value.ok)
    return ''

  return i18n.t(
    `devtools:converters.timestampConverter.errors.${parsedResult.value.error}`,
  )
})

const rows = computed(() => {
  if (!parsed.value)
    return []

  return [
    {
      key: 'unixSeconds',
      label: i18n.t('devtools:converters.timestampConverter.fields.unixSeconds'),
      value: String(parsed.value.unixSeconds),
    },
    {
      key: 'unixMilliseconds',
      label: i18n.t('devtools:converters.timestampConverter.fields.unixMilliseconds'),
      value: String(parsed.value.unixMilliseconds),
    },
    {
      key: 'isoUtc',
      label: i18n.t('devtools:converters.timestampConverter.fields.isoUtc'),
      value: parsed.value.isoUtc,
    },
    {
      key: 'local',
      label: i18n.t('devtools:converters.timestampConverter.fields.local'),
      value: parsed.value.local,
    },
    {
      key: 'utc',
      label: i18n.t('devtools:converters.timestampConverter.fields.utc'),
      value: parsed.value.utc,
    },
    {
      key: 'relative',
      label: i18n.t('devtools:converters.timestampConverter.fields.relative'),
      value: parsed.value.relative,
    },
  ]
})

function setNow() {
  const now = Date.now()
  input.value = unitMode.value === 'milliseconds'
    ? String(now)
    : String(Math.floor(now / 1000))
}
</script>

<template>
  <div class="space-y-6">
    <UiHeading
      :title="title"
      :description="description"
    />

    <div class="grid gap-4 md:grid-cols-[1fr_auto]">
      <div class="space-y-2">
        <UiHeading
          :title="i18n.t('devtools:converters.timestampConverter.input')"
          :level="3"
        />
        <div class="flex items-start gap-2">
          <div class="min-w-0 flex-1">
            <UiInput
              v-model="input"
              :placeholder="i18n.t('devtools:converters.timestampConverter.placeholder')"
              :error="errorMessage"
              class="h-7 font-mono"
              clearable
            />
          </div>
          <Button
            variant="outline"
            @click="setNow"
          >
            {{ i18n.t('devtools:converters.timestampConverter.now') }}
          </Button>
        </div>
      </div>

      <div class="space-y-2">
        <UiHeading
          :title="i18n.t('devtools:converters.timestampConverter.unit')"
          :level="3"
        />
        <Select.Select v-model="unitMode">
          <Select.SelectTrigger class="w-40">
            <Select.SelectValue />
          </Select.SelectTrigger>
          <Select.SelectContent>
            <Select.SelectItem value="auto">
              {{ i18n.t('devtools:converters.timestampConverter.units.auto') }}
            </Select.SelectItem>
            <Select.SelectItem value="seconds">
              {{ i18n.t('devtools:converters.timestampConverter.units.seconds') }}
            </Select.SelectItem>
            <Select.SelectItem value="milliseconds">
              {{ i18n.t('devtools:converters.timestampConverter.units.milliseconds') }}
            </Select.SelectItem>
          </Select.SelectContent>
        </Select.Select>
      </div>
    </div>

    <div
      v-if="parsed"
      class="space-y-4"
    >
      <div class="flex items-center gap-2">
        <UiText
          variant="xs"
          muted
        >
          {{ i18n.t('devtools:converters.timestampConverter.detected') }}:
        </UiText>
        <Badge variant="secondary">
          {{ i18n.t(`devtools:converters.timestampConverter.detectedTypes.${parsed.detected}`) }}
        </Badge>
      </div>

      <div class="grid grid-cols-[max-content_1fr_max-content] items-center gap-4">
        <template
          v-for="row in rows"
          :key="row.key"
        >
          <UiText
            as="div"
            weight="medium"
          >
            {{ row.label }}
          </UiText>
          <UiInput
            :model-value="row.value"
            class="font-mono"
            readonly
          />
          <Button
            variant="icon"
            size="icon"
            :title="i18n.t('button.copy')"
            @click="copy(row.value)"
          >
            <Copy />
          </Button>
        </template>
      </div>
    </div>
  </div>
</template>
