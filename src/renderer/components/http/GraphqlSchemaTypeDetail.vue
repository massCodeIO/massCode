<script setup lang="ts">
import type { SchemaTypeDetail } from './graphqlSchema'
import { i18n } from '@/electron'

const props = defineProps<{
  type: SchemaTypeDetail
}>()

const emit = defineEmits<{
  selectType: [typeName: string]
}>()

const hasContent = computed(() =>
  Boolean(
    props.type.description
    || props.type.interfaces?.length
    || props.type.fields?.length
    || props.type.enumValues?.length
    || props.type.possibleTypes?.length
    || props.type.specifiedByURL,
  ),
)
</script>

<template>
  <UiText
    v-if="!hasContent"
    as="p"
    variant="xs"
    muted
  >
    {{ i18n.t("spaces.http.graphql.noDescription") }}
  </UiText>

  <UiText
    v-if="type.description"
    as="p"
    variant="xs"
    muted
  >
    {{ type.description }}
  </UiText>

  <div
    v-if="type.interfaces?.length"
    class="space-y-1"
  >
    <UiText
      variant="xs"
      muted
      uppercase
    >
      {{ i18n.t("spaces.http.graphql.implements") }}
    </UiText>
    <div class="flex flex-wrap gap-1">
      <button
        v-for="iface in type.interfaces"
        :key="iface"
        type="button"
        class="text-primary font-mono text-xs hover:underline"
        @click="emit('selectType', iface)"
      >
        {{ iface }}
      </button>
    </div>
  </div>

  <div
    v-if="type.fields?.length"
    class="space-y-1.5"
  >
    <UiText
      variant="xs"
      muted
      uppercase
    >
      {{
        i18n.t(
          type.kind === 'Input'
            ? 'spaces.http.graphql.inputFields'
            : 'spaces.http.graphql.fields',
        )
      }}
    </UiText>
    <div
      v-for="field in type.fields"
      :key="field.name"
      class="border-border space-y-0.5 rounded-md border p-2"
    >
      <div class="flex flex-wrap items-baseline gap-1 font-mono text-xs">
        <span :class="field.deprecationReason ? 'line-through opacity-70' : ''">
          {{ field.name }}
        </span>
        <span class="text-muted-foreground">:</span>
        <button
          type="button"
          class="text-primary hover:underline"
          @click="emit('selectType', field.typeName)"
        >
          {{ field.typeText }}
        </button>
        <span
          v-if="field.defaultValue !== null"
          class="text-muted-foreground"
        >
          = {{ field.defaultValue }}
        </span>
        <span
          v-if="field.deprecationReason"
          class="bg-muted text-muted-foreground ml-auto rounded px-1 text-[10px]"
        >
          {{ i18n.t("spaces.http.graphql.deprecated") }}
        </span>
      </div>
      <div
        v-if="field.args.length"
        class="border-border/70 ml-2 space-y-1 border-l pl-2 font-mono text-[11px]"
      >
        <div
          v-for="arg in field.args"
          :key="arg.name"
          class="space-y-0.5"
        >
          <div class="flex flex-wrap items-baseline gap-1">
            <span class="text-muted-foreground">{{ arg.name }}:</span>
            <button
              type="button"
              class="text-primary hover:underline"
              @click="emit('selectType', arg.typeName)"
            >
              {{ arg.typeText }}
            </button>
            <span
              v-if="arg.defaultValue !== null"
              class="text-muted-foreground"
            >
              = {{ arg.defaultValue }}
            </span>
          </div>
          <UiText
            v-if="arg.description"
            as="p"
            variant="xs"
            muted
            class="font-sans"
          >
            {{ arg.description }}
          </UiText>
        </div>
      </div>
      <UiText
        v-if="field.deprecationReason"
        as="p"
        variant="xs"
        muted
      >
        {{ field.deprecationReason }}
      </UiText>
      <UiText
        v-if="field.description"
        as="p"
        variant="xs"
        muted
      >
        {{ field.description }}
      </UiText>
    </div>
  </div>

  <div
    v-if="type.enumValues?.length"
    class="space-y-1"
  >
    <UiText
      variant="xs"
      muted
      uppercase
    >
      {{ i18n.t("spaces.http.graphql.enumValues") }}
    </UiText>
    <div
      v-for="val in type.enumValues"
      :key="val.name"
      class="border-border space-y-0.5 rounded-md border px-2 py-1.5"
    >
      <div class="flex items-center gap-1 font-mono text-xs">
        <span :class="val.deprecationReason ? 'line-through opacity-70' : ''">
          {{ val.name }}
        </span>
        <span
          v-if="val.deprecationReason"
          class="bg-muted text-muted-foreground ml-auto rounded px-1 text-[10px]"
        >
          {{ i18n.t("spaces.http.graphql.deprecated") }}
        </span>
      </div>
      <UiText
        v-if="val.deprecationReason"
        as="p"
        variant="xs"
        muted
      >
        {{ val.deprecationReason }}
      </UiText>
      <UiText
        v-if="val.description"
        as="p"
        variant="xs"
        muted
      >
        {{ val.description }}
      </UiText>
    </div>
  </div>

  <div
    v-if="type.possibleTypes?.length"
    class="space-y-1"
  >
    <UiText
      variant="xs"
      muted
      uppercase
    >
      {{ i18n.t("spaces.http.graphql.possibleTypes") }}
    </UiText>
    <div class="flex flex-col items-start gap-1">
      <button
        v-for="possible in type.possibleTypes"
        :key="possible"
        type="button"
        class="text-primary font-mono text-xs hover:underline"
        @click="emit('selectType', possible)"
      >
        {{ possible }}
      </button>
    </div>
  </div>

  <UiText
    v-if="type.specifiedByURL"
    as="p"
    variant="xs"
    mono
    muted
    class="break-all"
  >
    {{ type.specifiedByURL }}
  </UiText>
</template>
