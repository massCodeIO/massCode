import type {
  GlobalPickerActionMode,
  GlobalPickerSettings,
  GlobalPickerStatus,
} from '~/shared/globalPicker'
import { ipc, store } from '@/electron'
import { isMac, isWindows as isWindowsPlatform } from '@/utils'
import { DEFAULT_GLOBAL_PICKER_SHORTCUT } from '~/shared/globalPicker'

function readInitialSettings(): GlobalPickerSettings {
  const stored = store.preferences.get<Partial<GlobalPickerSettings>>(
    'globalPicker',
  )
  return {
    enabled: stored?.enabled === true,
    shortcut: stored?.shortcut || DEFAULT_GLOBAL_PICKER_SHORTCUT,
    actionMode: stored?.actionMode === 'paste' ? 'paste' : 'copy',
    restoreClipboard: stored?.restoreClipboard !== false,
  }
}

const status = ref<GlobalPickerStatus | null>(null)
const isSaving = ref(false)

export function useGlobalPickerPreferences() {
  const initialSettings = readInitialSettings()
  const settings = computed(() => status.value?.settings ?? initialSettings)

  const isWayland = computed(
    () =>
      status.value?.platform.platform === 'linux'
      && status.value?.platform.sessionType === 'wayland',
  )

  const isMacOs = computed(() =>
    status.value ? status.value.platform.platform === 'darwin' : isMac,
  )

  const isWindows = computed(() =>
    status.value ? status.value.platform.platform === 'win32' : isWindowsPlatform,
  )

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

  function updateActionMode(value: unknown) {
    if (value === 'copy' || value === 'paste') {
      void updateSettings({ actionMode: value as GlobalPickerActionMode })
    }
  }

  return {
    status,
    settings,
    isSaving,
    isWayland,
    isMacOs,
    isWindows,
    isLinuxX11,
    loadStatus,
    updateSettings,
    requestAccessibility,
    testPicker,
    updateActionMode,
  }
}
