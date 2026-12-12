<script setup lang="ts">
import type { Component } from 'vue'
import { preferencesKeys } from '@/components/preferences/keys'
import { i18n, store } from '@/electron'
import { router, RouterName } from '@/router'
import { getSpaceDefinitions } from '@/spaceDefinitions'
import { isMac } from '@/utils'
import {
  Calculator,
  Code2,
  Globe,
  HardDrive,
  Heart,
  Info,
  Notebook,
  Palette,
  Plug,
  RefreshCw,
  ScanSearch,
  Send,
  Sparkles,
  Zap,
} from 'lucide-vue-next'
import { RouterLink, useRoute } from 'vue-router'

const route = useRoute()

const scrollRef = useTemplateRef<HTMLElement>('scrollRef')

const isActiveRoute = computed(() => {
  return (name: string) => route.name === name
})

const nav: { label: string, name: string, icon: Component }[] = [
  {
    label: i18n.t('preferences:storage.label'),
    name: RouterName.preferencesStorage,
    icon: HardDrive,
  },
  {
    label: i18n.t('preferences:editor.label'),
    name: RouterName.preferencesEditor,
    icon: Code2,
  },
  {
    label: i18n.t('preferences:notesEditor.label'),
    name: RouterName.preferencesNotesEditor,
    icon: Notebook,
  },
  {
    label: i18n.t('preferences:http.label'),
    name: RouterName.preferencesHttp,
    icon: Send,
  },
  {
    label: i18n.t('preferences:math.label'),
    name: RouterName.preferencesMath,
    icon: Calculator,
  },
  {
    label: i18n.t('preferences:language.label'),
    name: RouterName.preferencesLanguage,
    icon: Globe,
  },
  {
    label: i18n.t('preferences:appearance.label'),
    name: RouterName.preferencesAppearance,
    icon: Palette,
  },
  {
    label: i18n.t('ai.title'),
    name: RouterName.preferencesAI,
    icon: Sparkles,
  },
  {
    label: i18n.t('ai.semantic.title'),
    name: RouterName.preferencesSemanticSearch,
    icon: ScanSearch,
  },
  {
    label: i18n.t('preferences:globalPicker.label'),
    name: RouterName.preferencesGlobalPicker,
    icon: Zap,
  },
  {
    label: i18n.t('preferences:api.label'),
    name: RouterName.preferencesAPI,
    icon: Plug,
  },
  {
    label: i18n.t('preferences:updates.label'),
    name: RouterName.preferencesUpdates,
    icon: RefreshCw,
  },
  {
    label: i18n.t('preferences:supporter.label'),
    name: RouterName.preferencesSupporter,
    icon: Heart,
  },
  {
    label: i18n.t('preferences:about.label'),
    name: RouterName.preferencesAbout,
    icon: Info,
  },
]

watch(
  () => route.name,
  (name) => {
    if (name && typeof name === 'string' && name.startsWith('preferences/')) {
      sessionStorage.setItem('preferences:lastRoute', name)
      scrollRef.value?.scrollTo({ top: 0, behavior: 'instant' })
    }
  },
  { immediate: true, flush: 'post' },
)

provide(preferencesKeys, {
  scrollRef,
})
</script>

<template>
  <LayoutTwoColumn
    :title="i18n.t('preferences:label')"
    :top-space="isMac ? 16 : 6"
    @back="
      () => {
        const savedSpace = getSpaceDefinitions().find(
          (s) => s.id === store.app.get('activeSpaceId'),
        );
        router.push(savedSpace?.to ?? { name: RouterName.main });
      }
    "
  >
    <template #left>
      <div class="scrollbar h-full min-h-0 overflow-y-auto px-2">
        <RouterLink
          v-for="item in nav"
          :key="item.name"
          class="cursor-default"
          :to="{ name: item.name }"
        >
          <UiMenuItem
            :label="item.label"
            :is-active="isActiveRoute(item.name)"
          >
            <template #icon>
              <component
                :is="item.icon"
                class="h-4 w-4"
              />
            </template>
          </UiMenuItem>
        </RouterLink>
      </div>
    </template>
    <template #right>
      <div
        ref="scrollRef"
        class="preferences-form scrollbar h-full min-h-0 overflow-y-auto px-5 pt-3 pb-5"
      >
        <AiPreferenceHandoff />
        <RouterView />
      </div>
    </template>
  </LayoutTwoColumn>
</template>

<style scoped>
@reference "../styles.css";

/* Shared dimensions for single-line controls across all preference pages. */
.preferences-form :deep(input:not([type])),
.preferences-form :deep(input[type="text"]),
.preferences-form :deep(input[type="password"]),
.preferences-form :deep(input[type="number"]),
.preferences-form :deep(input[type="url"]),
.preferences-form :deep(input[type="email"]),
.preferences-form :deep(input[type="search"]),
.preferences-form :deep([data-slot="button"]),
.preferences-form :deep([data-slot="select-trigger"]) {
  @apply box-border h-7 text-sm;
}
</style>
