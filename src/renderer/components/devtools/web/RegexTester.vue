<script setup lang="ts">
import type { RegexFlag, RegexPreset } from './regex'
import { Badge } from '@/components/ui/shadcn/badge'
import { Button } from '@/components/ui/shadcn/button'
import * as ToggleGroup from '@/components/ui/shadcn/toggle-group'
import { useCopyToClipboard } from '@/composables'
import { i18n } from '@/electron'
import {
  evaluateRegex,
  MAX_REGEX_MATCHES,
  REGEX_FLAGS,
  REGEX_PRESETS,
} from './regex'

const pattern = ref(REGEX_PRESETS[0].pattern)
const activeFlags = ref<RegexFlag[]>([...REGEX_PRESETS[0].flags])
const testString = ref(REGEX_PRESETS[0].sampleText)
const copy = useCopyToClipboard()

const title = computed(() => i18n.t('devtools:web.regexTester.label'))
const description = computed(() =>
  i18n.t('devtools:web.regexTester.description'),
)

const flagsString = computed(() =>
  REGEX_FLAGS.filter(flag => activeFlags.value.includes(flag)).join(''),
)

const evaluation = computed(() =>
  evaluateRegex(pattern.value, flagsString.value, testString.value),
)

function applyPreset(preset: RegexPreset) {
  pattern.value = preset.pattern
  activeFlags.value = [...preset.flags]
  testString.value = preset.sampleText
}

function hasGroups(groups: Array<string | undefined>): boolean {
  return groups.length > 0
}

function hasNamedGroups(namedGroups: Record<string, string | undefined>): boolean {
  return Object.keys(namedGroups).length > 0
}

function copyAllMatches() {
  const values = evaluation.value.matches.map(match => match.value).join('\n')
  if (values)
    void copy(values)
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
        {{ i18n.t('devtools:web.regexTester.presets') }}
      </UiText>
      <div class="flex flex-wrap gap-2">
        <Button
          v-for="preset in REGEX_PRESETS"
          :key="preset.id"
          variant="outline"
          size="sm"
          @click="applyPreset(preset)"
        >
          {{ i18n.t(`devtools:web.regexTester.presetItems.${preset.id}`) }}
        </Button>
      </div>
    </div>

    <div class="grid gap-4 md:grid-cols-[1fr_auto]">
      <div class="space-y-2">
        <UiHeading
          :title="i18n.t('devtools:web.regexTester.pattern')"
          :level="3"
        />
        <UiInput
          v-model="pattern"
          :placeholder="i18n.t('devtools:web.regexTester.patternPlaceholder')"
          :error="evaluation.error"
          class="h-7 font-mono"
          clearable
        />
      </div>

      <div class="space-y-2">
        <UiHeading
          :title="i18n.t('devtools:web.regexTester.flags')"
          :level="3"
        />
        <ToggleGroup.ToggleGroup
          v-model="activeFlags"
          type="multiple"
          variant="outline"
        >
          <ToggleGroup.ToggleGroupItem
            v-for="flag in REGEX_FLAGS"
            :key="flag"
            :value="flag"
            :title="i18n.t(`devtools:web.regexTester.flagDescriptions.${flag}`)"
            class="w-7 px-0 font-mono"
          >
            {{ flag }}
          </ToggleGroup.ToggleGroupItem>
        </ToggleGroup.ToggleGroup>
      </div>
    </div>

    <div class="space-y-2">
      <UiHeading
        :title="i18n.t('devtools:web.regexTester.testString')"
        :level="3"
      />
      <UiInput
        v-model="testString"
        type="textarea"
        :rows="5"
        :placeholder="i18n.t('devtools:web.regexTester.testStringPlaceholder')"
        class="font-mono"
        clearable
      />
    </div>

    <div class="space-y-2">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <UiHeading
          :title="i18n.t('devtools:web.regexTester.highlightedMatches')"
          :level="3"
          class="mb-0"
        />
        <div class="flex items-center gap-2">
          <Badge variant="secondary">
            {{ i18n.t('devtools:web.regexTester.matchCount', { count: evaluation.matches.length }) }}
          </Badge>
          <Badge
            v-if="evaluation.truncated"
            variant="outline"
          >
            {{ i18n.t('devtools:web.regexTester.truncated', { max: MAX_REGEX_MATCHES }) }}
          </Badge>
        </div>
      </div>

      <pre
        v-if="testString"
        class="bg-muted/40 border-border scrollbar max-h-60 overflow-auto rounded-lg border p-3 font-mono text-xs leading-relaxed break-words whitespace-pre-wrap"
      ><template
        v-for="(segment, idx) in evaluation.segments"
        :key="idx"
      ><mark
        v-if="segment.isMatch"
        class="bg-primary/20 text-foreground ring-primary/40 rounded-xs px-0.5 ring-1"
      >{{ segment.text }}</mark><template v-else>{{ segment.text }}</template></template></pre>

      <UiText
        v-else
        as="div"
        muted
        class="border-border rounded-lg border border-dashed py-6 text-center"
      >
        {{ i18n.t('devtools:web.regexTester.noMatches') }}
      </UiText>
    </div>

    <div class="space-y-2">
      <div class="flex items-center justify-between gap-2">
        <UiHeading
          :title="i18n.t('devtools:web.regexTester.matches')"
          :level="3"
          class="mb-0"
        />
        <Button
          v-if="evaluation.matches.length > 0"
          variant="outline"
          size="sm"
          @click="copyAllMatches"
        >
          {{ i18n.t('devtools:web.regexTester.copyMatches') }}
        </Button>
      </div>

      <div
        v-if="evaluation.matches.length > 0"
        class="border-border divide-border scrollbar max-h-80 divide-y overflow-y-auto rounded-lg border"
      >
        <div
          v-for="match in evaluation.matches"
          :key="match.index"
          class="space-y-1.5 p-3 text-xs"
        >
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-2">
              <Badge
                variant="outline"
                class="font-mono"
              >
                #{{ match.index + 1 }}
              </Badge>
              <code class="bg-muted rounded px-1.5 py-0.5 font-mono break-all">
                {{ match.value || '""' }}
              </code>
            </div>
            <UiText
              variant="xs"
              muted
              mono
            >
              {{ i18n.t('devtools:web.regexTester.position', { start: match.start, end: match.end }) }}
            </UiText>
          </div>

          <div
            v-if="hasGroups(match.groups)"
            class="flex flex-wrap items-center gap-1.5 pt-1"
          >
            <UiText
              variant="xs"
              muted
            >
              {{ i18n.t('devtools:web.regexTester.groups') }}:
            </UiText>
            <Badge
              v-for="(groupValue, groupIdx) in match.groups"
              :key="groupIdx"
              variant="secondary"
              class="font-mono"
            >
              ${{ groupIdx + 1 }}: {{ groupValue ?? 'undefined' }}
            </Badge>
          </div>

          <div
            v-if="hasNamedGroups(match.namedGroups)"
            class="flex flex-wrap items-center gap-1.5 pt-0.5"
          >
            <UiText
              variant="xs"
              muted
            >
              {{ i18n.t('devtools:web.regexTester.namedGroups') }}:
            </UiText>
            <Badge
              v-for="(groupValue, groupName) in match.namedGroups"
              :key="groupName"
              variant="outline"
              class="font-mono"
            >
              {{ groupName }}={{ groupValue ?? 'undefined' }}
            </Badge>
          </div>
        </div>
      </div>

      <UiText
        v-else
        as="div"
        muted
        class="py-4"
      >
        {{ i18n.t('devtools:web.regexTester.noMatches') }}
      </UiText>
    </div>
  </div>
</template>
