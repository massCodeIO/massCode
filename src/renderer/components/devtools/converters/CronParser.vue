<script setup lang="ts">
import type { CronFieldKey, CronTimezone } from './cron'
import { Button } from '@/components/ui/shadcn/button'
import * as Select from '@/components/ui/shadcn/select'
import { useCopyToClipboard } from '@/composables'
import { i18n } from '@/electron'
import {
  CRON_PRESETS,
  describeCron,
  getNextCronRuns,
  parseCronExpression,
} from './cron'

const expression = ref('*/15 * * * *')
const timezone = ref<CronTimezone>('local')
const runCount = ref('10')
const copy = useCopyToClipboard()

const title = computed(() => i18n.t('devtools:converters.cronParser.label'))
const description = computed(() =>
  i18n.t('devtools:converters.cronParser.description'),
)

const FIELD_KEYS: readonly CronFieldKey[] = [
  'minute',
  'hour',
  'dayOfMonth',
  'month',
  'dayOfWeek',
]

const parsedResult = computed(() => parseCronExpression(expression.value))

const errorMessage = computed(() => {
  if (parsedResult.value.ok)
    return ''

  const { code, field } = parsedResult.value.error
  const fieldLabel = field
    ? i18n.t(`devtools:converters.cronParser.fields.${field}`)
    : ''

  return i18n.t(`devtools:converters.cronParser.errors.${code}`, {
    field: fieldLabel,
  })
})

const cronDescription = computed(() => {
  if (!parsedResult.value.ok)
    return null

  return describeCron(parsedResult.value.parsed)
})

const upcomingRuns = computed(() => {
  if (!parsedResult.value.ok)
    return []

  const dates = getNextCronRuns(parsedResult.value.parsed, Number(runCount.value), {
    timezone: timezone.value,
  })

  return dates.map((date) => {
    const pad = (value: number) => String(value).padStart(2, '0')
    const formatted = timezone.value === 'utc'
      ? `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:00 UTC`
      : `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:00`

    return {
      iso: date.toISOString(),
      formatted,
    }
  })
})

function applyPreset(presetExpression: string) {
  expression.value = presetExpression
}

function copyAllRuns() {
  const lines = upcomingRuns.value.map(item => item.formatted).join('\n')
  if (lines)
    void copy(lines)
}
</script>

<template>
  <div class="space-y-6">
    <UiHeading
      :title="title"
      :description="description"
    />

    <div class="space-y-2">
      <UiText
        as="div"
        variant="xs"
        muted
        uppercase
      >
        {{ i18n.t('devtools:converters.cronParser.presets') }}
      </UiText>
      <div class="flex flex-wrap gap-2">
        <Button
          v-for="preset in CRON_PRESETS"
          :key="preset.id"
          variant="outline"
          size="sm"
          @click="applyPreset(preset.expression)"
        >
          {{ i18n.t(`devtools:converters.cronParser.presetItems.${preset.id}`) }}
        </Button>
      </div>
    </div>

    <div class="grid gap-4 md:grid-cols-[1fr_auto_auto]">
      <div class="space-y-2">
        <UiHeading
          :title="i18n.t('devtools:converters.cronParser.expression')"
          :level="3"
        />
        <UiInput
          v-model="expression"
          :placeholder="i18n.t('devtools:converters.cronParser.expressionPlaceholder')"
          :error="errorMessage"
          class="h-7 font-mono"
          clearable
        />
      </div>

      <div class="space-y-2">
        <UiHeading
          :title="i18n.t('devtools:converters.cronParser.timezone')"
          :level="3"
        />
        <Select.Select v-model="timezone">
          <Select.SelectTrigger class="w-32">
            <Select.SelectValue />
          </Select.SelectTrigger>
          <Select.SelectContent>
            <Select.SelectItem value="local">
              {{ i18n.t('devtools:converters.cronParser.timezoneLocal') }}
            </Select.SelectItem>
            <Select.SelectItem value="utc">
              {{ i18n.t('devtools:converters.cronParser.timezoneUtc') }}
            </Select.SelectItem>
          </Select.SelectContent>
        </Select.Select>
      </div>

      <div class="space-y-2">
        <UiHeading
          :title="i18n.t('devtools:converters.cronParser.runCount')"
          :level="3"
        />
        <Select.Select v-model="runCount">
          <Select.SelectTrigger class="w-24">
            <Select.SelectValue />
          </Select.SelectTrigger>
          <Select.SelectContent>
            <Select.SelectItem value="5">
              5
            </Select.SelectItem>
            <Select.SelectItem value="10">
              10
            </Select.SelectItem>
            <Select.SelectItem value="20">
              20
            </Select.SelectItem>
          </Select.SelectContent>
        </Select.Select>
      </div>
    </div>

    <div
      v-if="parsedResult.ok && cronDescription"
      class="space-y-6"
    >
      <div class="space-y-2">
        <div class="flex items-center justify-between gap-2">
          <UiHeading
            :title="i18n.t('devtools:converters.cronParser.summary')"
            :level="3"
            class="mb-0"
          />
          <Button
            variant="outline"
            size="sm"
            @click="copy(cronDescription.summary)"
          >
            {{ i18n.t('button.copy') }}
          </Button>
        </div>
        <div class="bg-muted/40 border-border rounded-lg border px-4 py-3">
          <UiText
            as="p"
            variant="base"
            weight="medium"
          >
            {{ cronDescription.summary }}
          </UiText>
        </div>
      </div>

      <div class="space-y-2">
        <UiHeading
          :title="i18n.t('devtools:converters.cronParser.breakdown')"
          :level="3"
        />
        <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div
            v-for="fieldKey in FIELD_KEYS"
            :key="fieldKey"
            class="bg-muted/30 border-border space-y-1 rounded-lg border p-3"
          >
            <UiText
              as="div"
              variant="xs"
              muted
            >
              {{ i18n.t(`devtools:converters.cronParser.fields.${fieldKey}`) }}
            </UiText>
            <UiText
              as="div"
              variant="sm"
              weight="medium"
              mono
            >
              {{ parsedResult.parsed[fieldKey].raw }}
            </UiText>
            <UiText
              as="div"
              variant="xs"
            >
              {{ cronDescription.fields[fieldKey] }}
            </UiText>
          </div>
        </div>
      </div>

      <div class="space-y-2">
        <div class="flex items-center justify-between gap-2">
          <UiHeading
            :title="i18n.t('devtools:converters.cronParser.nextRuns')"
            :level="3"
            class="mb-0"
          />
          <Button
            v-if="upcomingRuns.length > 0"
            variant="outline"
            size="sm"
            @click="copyAllRuns"
          >
            {{ i18n.t('devtools:converters.cronParser.copyAll') }}
          </Button>
        </div>

        <div
          v-if="upcomingRuns.length > 0"
          class="border-border divide-border divide-y rounded-lg border"
        >
          <div
            v-for="(run, idx) in upcomingRuns"
            :key="run.iso"
            class="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
          >
            <div class="flex items-center gap-3">
              <UiText
                variant="xs"
                muted
                mono
              >
                {{ idx + 1 }}.
              </UiText>
              <UiText
                variant="sm"
                mono
              >
                {{ run.formatted }}
              </UiText>
            </div>
            <UiText
              variant="xs"
              muted
              mono
            >
              {{ run.iso }}
            </UiText>
          </div>
        </div>

        <UiText
          v-else
          as="div"
          muted
          class="py-4"
        >
          {{ i18n.t('devtools:converters.cronParser.noUpcomingRuns') }}
        </UiText>
      </div>
    </div>
  </div>
</template>
