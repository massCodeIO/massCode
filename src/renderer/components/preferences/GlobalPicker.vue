<script setup lang="ts">
import type {
  GlobalPickerActionMode,
  GlobalPickerSettings,
  GlobalPickerStatus,
} from '~/shared/globalPicker'
import { Button } from '@/components/ui/shadcn/button'
import * as Select from '@/components/ui/shadcn/select'
import { Switch } from '@/components/ui/shadcn/switch'
import { i18n, ipc } from '@/electron'
import {
  DEFAULT_GLOBAL_PICKER_SHORTCUT,
  normalizeGlobalPickerShortcut,
} from '~/shared/globalPicker'

const status = ref<GlobalPickerStatus | null>(null)
const isSaving = ref(false)
const isRecordingShortcut = ref(false)
const shortcutInvalidError = ref(false)

const isWayland = computed(
  () =>
    status.value?.platform.platform === 'linux'
    && status.value?.platform.sessionType === 'wayland',
)

const isMacOs = computed(() => status.value?.platform.platform === 'darwin')
const isWindows = computed(() => status.value?.platform.platform === 'win32')
const isLinuxX11 = computed(
  () =>
    status.value?.platform.platform === 'linux'
    && status.value?.platform.sessionType !== 'wayland',
)

async function loadStatus() {
  status.value = (await ipc.invoke(
    'system:global-picker:status',
    null,
  )) as GlobalPickerStatus
}

async function updateSettings(partial: Partial<GlobalPickerSettings>) {
  isSaving.value = true
  try {
    status.value = (await ipc.invoke(
      'system:global-picker:configure',
      partial,
    )) as GlobalPickerStatus
  }
  finally {
    isSaving.value = false
  }
}

async function requestAccessibility() {
  status.value = (await ipc.invoke(
    'system:global-picker:request-accessibility',
    null,
  )) as GlobalPickerStatus
}

async function testPicker() {
  await ipc.invoke('system:global-picker:open', null)
}

function resetShortcut() {
  shortcutInvalidError.value = false
  isRecordingShortcut.value = false
  void updateSettings({ shortcut: DEFAULT_GLOBAL_PICKER_SHORTCUT })
}

function codeToAcceleratorKey(event: KeyboardEvent): string | null {
  const { code, key } = event
  if (code === 'Space')
    return 'Space'
  if (/^Key[A-Z]$/.test(code))
    return code.slice(3)
  if (/^Digit\d$/.test(code))
    return code.slice(5)
  if (/^F(?:[1-9]|1\d|2[0-4])$/.test(code))
    return code

  const codeMap: Record<string, string> = {
    Minus: '-',
    Equal: '=',
    BracketLeft: '[',
    BracketRight: ']',
    Backslash: '\\',
    Semicolon: ';',
    Quote: '\'',
    Comma: ',',
    Period: '.',
    Slash: '/',
    Backquote: '`',
    Enter: 'Return',
    Tab: 'Tab',
    ArrowUp: 'Up',
    ArrowDown: 'Down',
    ArrowLeft: 'Left',
    ArrowRight: 'Right',
    Home: 'Home',
    End: 'End',
    PageUp: 'PageUp',
    PageDown: 'PageDown',
  }
  if (codeMap[code])
    return codeMap[code]

  if (key.length === 1 && /^[a-z0-9]$/i.test(key))
    return key.toUpperCase()

  return null
}

function handleRecorderKeydown(event: KeyboardEvent) {
  if (!isRecordingShortcut.value)
    return

  event.preventDefault()
  event.stopPropagation()

  if (event.key === 'Escape') {
    isRecordingShortcut.value = false
    shortcutInvalidError.value = false
    return
  }

  if (['Control', 'Shift', 'Alt', 'Meta'].includes(event.key))
    return

  const modifiers: string[] = []
  if (event.metaKey)
    modifiers.push('Command')
  if (event.ctrlKey)
    modifiers.push('Control')
  if (event.altKey)
    modifiers.push('Alt')
  if (event.shiftKey)
    modifiers.push('Shift')

  const mainKey = codeToAcceleratorKey(event)
  if (!modifiers.length || !mainKey) {
    shortcutInvalidError.value = true
    return
  }

  const candidate = normalizeGlobalPickerShortcut([...modifiers, mainKey].join('+'))
  if (!candidate) {
    shortcutInvalidError.value = true
    return
  }

  shortcutInvalidError.value = false
  isRecordingShortcut.value = false
  void updateSettings({ shortcut: candidate })
}

function handleActionModeChange(value: unknown) {
  if (value === 'copy' || value === 'paste') {
    void updateSettings({ actionMode: value as GlobalPickerActionMode })
  }
}

onMounted(() => {
  void loadStatus()
})
</script>

<template>
  <div class="space-y-4">
    <UiMenuFormSection
      :label="i18n.t('preferences:globalPicker.label')"
      :description="i18n.t('preferences:globalPicker.description')"
    >
      <UiMenuFormItem
        :label="i18n.t('preferences:globalPicker.enabled.label')"
      >
        <Switch
          :checked="status?.settings.enabled ?? false"
          :disabled="!status || isSaving"
          @update:checked="updateSettings({ enabled: $event })"
        />
        <template #description>
          {{ i18n.t("preferences:globalPicker.enabled.description") }}
        </template>
      </UiMenuFormItem>

      <UiMenuFormItem
        :label="i18n.t('preferences:globalPicker.shortcut.label')"
      >
        <div class="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            :disabled="!status || isSaving"
            class="min-w-44 justify-start font-mono text-xs"
            @click="
              isRecordingShortcut = !isRecordingShortcut;
              shortcutInvalidError = false;
            "
            @keydown="handleRecorderKeydown"
            @blur="isRecordingShortcut = false"
          >
            {{
              isRecordingShortcut
                ? i18n.t("preferences:globalPicker.shortcut.recording")
                : status?.settings.shortcut || DEFAULT_GLOBAL_PICKER_SHORTCUT
            }}
          </Button>
          <Button
            variant="ghost"
            :disabled="!status || isSaving"
            @click="resetShortcut"
          >
            {{ i18n.t("preferences:globalPicker.shortcut.reset") }}
          </Button>
        </div>
        <div
          v-if="status?.settings.enabled || shortcutInvalidError"
          class="mt-1.5"
        >
          <UiStatus
            v-if="shortcutInvalidError"
            state="error"
          >
            {{ i18n.t("preferences:globalPicker.shortcut.invalid") }}
          </UiStatus>
          <UiStatus
            v-else-if="status?.registered"
            state="done"
          >
            {{ i18n.t("preferences:globalPicker.shortcut.registered") }}
          </UiStatus>
          <UiStatus
            v-else-if="status?.registrationError"
            state="error"
          >
            {{ i18n.t("preferences:globalPicker.shortcut.conflict") }}
          </UiStatus>
        </div>
        <template #description>
          {{ i18n.t("preferences:globalPicker.shortcut.description") }}
        </template>
      </UiMenuFormItem>

      <UiMenuFormItem
        :label="i18n.t('preferences:globalPicker.actionMode.label')"
      >
        <Select.Select
          :model-value="status?.settings.actionMode ?? 'copy'"
          :disabled="!status || isSaving"
          @update:model-value="handleActionModeChange"
        >
          <Select.SelectTrigger class="w-64">
            <Select.SelectValue />
          </Select.SelectTrigger>
          <Select.SelectContent>
            <Select.SelectItem value="copy">
              {{ i18n.t("preferences:globalPicker.actionMode.copy") }}
            </Select.SelectItem>
            <Select.SelectItem
              value="paste"
              :disabled="isWayland"
            >
              {{ i18n.t("preferences:globalPicker.actionMode.paste") }}
            </Select.SelectItem>
          </Select.SelectContent>
        </Select.Select>
        <template #description>
          {{
            isWayland
              ? i18n.t("preferences:globalPicker.platform.waylandNote")
              : i18n.t("preferences:globalPicker.actionMode.description")
          }}
        </template>
      </UiMenuFormItem>

      <UiMenuFormItem
        v-if="status?.settings.actionMode === 'paste'"
        :label="i18n.t('preferences:globalPicker.restoreClipboard.label')"
      >
        <Switch
          :checked="status?.settings.restoreClipboard ?? true"
          :disabled="!status || isSaving"
          @update:checked="updateSettings({ restoreClipboard: $event })"
        />
        <template #description>
          {{ i18n.t("preferences:globalPicker.restoreClipboard.description") }}
        </template>
      </UiMenuFormItem>
    </UiMenuFormSection>

    <UiMenuFormSection
      :label="i18n.t('preferences:globalPicker.platform.label')"
    >
      <UiMenuFormItem
        v-if="isMacOs"
        :label="i18n.t('preferences:globalPicker.platform.accessibility.label')"
      >
        <div class="flex flex-wrap items-center gap-2">
          <UiStatus
            :state="status?.platform.accessibilityTrusted ? 'done' : 'error'"
          >
            {{
              status?.platform.accessibilityTrusted
                ? i18n.t(
                  "preferences:globalPicker.platform.accessibility.granted",
                )
                : i18n.t(
                  "preferences:globalPicker.platform.accessibility.missing",
                )
            }}
          </UiStatus>
          <Button
            v-if="!status?.platform.accessibilityTrusted"
            variant="outline"
            @click="requestAccessibility"
          >
            {{
              i18n.t(
                "preferences:globalPicker.platform.accessibility.request",
              )
            }}
          </Button>
          <Button
            variant="ghost"
            @click="loadStatus"
          >
            {{ i18n.t("preferences:globalPicker.platform.refresh") }}
          </Button>
        </div>
        <template #description>
          {{
            i18n.t(
              "preferences:globalPicker.platform.accessibility.description",
            )
          }}
        </template>
      </UiMenuFormItem>

      <UiMenuFormItem
        v-else-if="isWindows"
        :label="i18n.t('preferences:globalPicker.platform.windows.label')"
      >
        <UiText
          as="div"
          variant="base"
          muted
        >
          {{ i18n.t("preferences:globalPicker.platform.windows.note") }}
        </UiText>
      </UiMenuFormItem>

      <UiMenuFormItem
        v-else-if="isWayland"
        :label="i18n.t('preferences:globalPicker.platform.wayland.label')"
      >
        <UiStatus state="error">
          {{ i18n.t("preferences:globalPicker.platform.waylandNote") }}
        </UiStatus>
      </UiMenuFormItem>

      <UiMenuFormItem
        v-else-if="isLinuxX11"
        :label="i18n.t('preferences:globalPicker.platform.linuxX11.label')"
      >
        <div class="flex flex-wrap items-center gap-2">
          <UiStatus
            :state="status?.platform.xdotoolAvailable ? 'done' : 'error'"
          >
            {{
              status?.platform.xdotoolAvailable
                ? i18n.t(
                  "preferences:globalPicker.platform.linuxX11.xdotoolFound",
                )
                : i18n.t(
                  "preferences:globalPicker.platform.linuxX11.xdotoolMissing",
                )
            }}
          </UiStatus>
        </div>
        <template #description>
          {{
            i18n.t("preferences:globalPicker.platform.linuxX11.description")
          }}
        </template>
      </UiMenuFormItem>

      <UiMenuFormItem :label="i18n.t('preferences:globalPicker.test.label')">
        <Button
          variant="outline"
          :disabled="!status"
          @click="testPicker"
        >
          {{ i18n.t("preferences:globalPicker.test.button") }}
        </Button>
        <template #description>
          {{ i18n.t("preferences:globalPicker.test.description") }}
        </template>
      </UiMenuFormItem>
    </UiMenuFormSection>
  </div>
</template>
