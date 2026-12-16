<script setup lang="ts">
import { Button } from '@/components/ui/shadcn/button'
import * as Tabs from '@/components/ui/shadcn/tabs'
import {
  useHttpExecute,
  useHttpImportDialog,
  useHttpRequests,
  useNavigationHistory,
  useSonner,
} from '@/composables'
import { useNativeHttpPanelBridge } from '@/composables/ai/nativeBridges'
import { useHttpRuntime } from '@/composables/spaces/http/useHttpRuntime'
import { useHttpUi } from '@/composables/spaces/http/useHttpUi'
import { useHttpWebSocket } from '@/composables/spaces/http/useHttpWebSocket'
import { i18n } from '@/electron'
import { navigateBack, navigateForward } from '@/ipc/listeners/deepLinks'
import { api } from '@/services/api'
import {
  ChevronLeft,
  ChevronRight,
  LoaderCircle,
  Send,
  Square,
  Terminal,
} from 'lucide-vue-next'
import {
  applyParsedCurlToDraft,
  canApplyCurlToRequest,
  captureCurlDraftSnapshot,
  extractHttpImportErrorMessage,
  formatCurlImportToast,
  hasMeaningfulCurlDraftContent,
  restoreCurlDraftSnapshot,
} from './curlImport'

const { currentDraft, currentRequest } = useHttpRequests()
const {
  executeCurrentRequest,
  isExecuting,
  isStreaming,
  cancelRequest,
  stopStream,
} = useHttpExecute()
const {
  draft: runtimeDraft,
  saving: runtimeSaving,
  groupDirty,
  groupInvalid,
  focusTarget,
  requestSaveError,
  saveError,
  conflict,
} = useHttpRuntime()
const { active: isWebSocketActive, isWebSocket } = useHttpWebSocket()
const { canGoBack, canGoForward } = useNavigationHistory()
const { openHttpImportDialog } = useHttpImportDialog()
const { sonner } = useSonner()
const isImportingCurl = ref(false)

const activeTab = ref<
  | 'settings'
  | 'message'
  | 'params'
  | 'headers'
  | 'body'
  | 'auth'
  | 'description'
  | 'assertions'
  | 'variables'
  | 'scripts'
>('params')

useNativeHttpPanelBridge('httpRequest', async (action, current) => {
  const available = isWebSocket.value
    ? ['settings', 'message', 'params', 'headers', 'auth', 'description']
    : [
        'settings',
        'params',
        'headers',
        'body',
        'auth',
        'description',
        'assertions',
        'variables',
        'scripts',
      ]
  if (!current())
    return { status: 'stale' }
  if (!available.includes(action.panel) || !currentDraft.value)
    return { status: 'unavailable' }
  activeTab.value = action.panel as typeof activeTab.value
  await nextTick()
  return {
    status: current() && activeTab.value === action.panel ? 'done' : 'stale',
    panel: activeTab.value,
  }
})

const { requestSettingsVersion } = useHttpUi()
watch(requestSettingsVersion, () => {
  activeTab.value = 'settings'
})

watch(isWebSocket, () => {
  activeTab.value = isWebSocket.value ? 'message' : 'params'
})
const editorRoot = useTemplateRef<HTMLElement>('editorRoot')
watch(focusTarget, async (target) => {
  if (!target)
    return
  activeTab.value = target.group === 'assertions' ? 'assertions' : 'variables'
  await nextTick()
  editorRoot.value
    ?.querySelector<HTMLInputElement>(
      `[data-runtime-field="${target.group}.${target.index}.${target.field}"]`,
    )
    ?.focus()
})

const paramsCount = computed(() => currentDraft.value?.query.length ?? 0)
const headersCount = computed(() => currentDraft.value?.headers.length ?? 0)
const authIndicator = computed(() => {
  const type = currentDraft.value?.auth.type
  if (!type || type === 'none' || type === 'inherit')
    return null
  return type === 'awssigv4' ? 'SigV4' : type
})
const bodyIndicator = computed(() => {
  const draft = currentDraft.value
  if (!draft)
    return null
  if (draft.bodyType === 'multipart' || draft.bodyType === 'form-urlencoded')
    return null
  if (!draft.body?.trim())
    return null
  return draft.bodyType
})
const canImportCurl = computed(() =>
  canApplyCurlToRequest({
    hasDraft: Boolean(currentDraft.value),
    hasRequest: Boolean(currentRequest.value),
    isExecuting: isExecuting.value,
    isImporting: isImportingCurl.value,
    isWebSocketActive: isWebSocketActive.value,
    pendingCloudDownload: currentRequest.value?.pendingCloudDownload,
    runtimeState: currentRequest.value?.runtimeState,
  }),
)

const isHistoryVisible = computed(() => canGoBack.value || canGoForward.value)

function onBackClick() {
  void navigateBack()
}

function onForwardClick() {
  void navigateForward()
}

async function onSend() {
  await executeCurrentRequest()
}

function openCurlImportDialog() {
  openHttpImportDialog(undefined, undefined, { tab: 'curl' })
}

async function onImportCurl(
  command: string,
  callbacks?: { onError?: (message: string) => void, onSuccess?: () => void },
) {
  const targetRequest = currentRequest.value
  const targetDraft = currentDraft.value
  if (!canImportCurl.value || !targetRequest || !targetDraft)
    return

  isImportingCurl.value = true
  try {
    const { data } = await api.httpImport.postHttpImportParseCurl({ command })
    if (
      currentRequest.value !== targetRequest
      || currentDraft.value !== targetDraft
      || currentRequest.value.runtimeState !== 'ready'
      || currentRequest.value.pendingCloudDownload
    ) {
      return
    }
    const parsed = data.requests[0]
    if (!parsed)
      return

    const previousSnapshot = captureCurlDraftSnapshot(targetDraft)
    const hadExistingContent = hasMeaningfulCurlDraftContent(previousSnapshot)
    applyParsedCurlToDraft(targetDraft, parsed)
    callbacks?.onSuccess?.()

    const toast = formatCurlImportToast(data)
    sonner({
      message: toast.message,
      type: toast.type,
      ...(hadExistingContent
        ? {
            action: {
              label: i18n.t('action.restore'),
              onClick: () => {
                if (
                  currentRequest.value === targetRequest
                  && currentDraft.value === targetDraft
                ) {
                  restoreCurlDraftSnapshot(targetDraft, previousSnapshot)
                }
              },
            },
            duration: 6000,
          }
        : {}),
    })
  }
  catch (error) {
    if (
      currentRequest.value !== targetRequest
      || currentDraft.value !== targetDraft
    ) {
      return
    }
    const message = await extractHttpImportErrorMessage(error)
    if (callbacks?.onError) {
      callbacks.onError(message)
    }
    else {
      sonner({
        message,
        type: 'error',
      })
    }
  }
  finally {
    isImportingCurl.value = false
  }
}
</script>

<template>
  <div
    v-if="!currentRequest"
    class="flex h-full flex-col"
  >
    <div
      class="flex h-[calc(40px-var(--content-top-offset))] shrink-0 items-center justify-end border-b px-2 pb-1"
    >
      <HttpPanelActions />
    </div>
    <div class="text-muted-foreground flex flex-1 flex-col items-center justify-center gap-3">
      <span>{{ i18n.t("spaces.http.editor.noSelected") }}</span>
      <Button
        variant="outline"
        size="sm"
        @click="openCurlImportDialog"
      >
        <Terminal class="size-4" />
        {{ i18n.t("spaces.http.action.importCurl") }}
      </Button>
    </div>
  </div>
  <div
    v-else-if="currentDraft"
    ref="editorRoot"
    class="flex h-full flex-col"
  >
    <div
      class="border-border flex h-[calc(40px-var(--content-top-offset))] shrink-0 items-center border-b px-2 pb-1"
    >
      <div class="flex min-w-0 flex-1 items-center gap-1 overflow-hidden">
        <div
          v-if="isHistoryVisible"
          class="flex shrink-0 items-center gap-0.5"
        >
          <UiActionButton
            :disabled="!canGoBack"
            :tooltip="i18n.t('menu:history.back')"
            shortcut="CommandOrControl+["
            @click="onBackClick"
          >
            <ChevronLeft class="h-3 w-3" />
          </UiActionButton>
          <UiActionButton
            :disabled="!canGoForward"
            :tooltip="i18n.t('menu:history.forward')"
            shortcut="CommandOrControl+]"
            @click="onForwardClick"
          >
            <ChevronRight class="h-3 w-3" />
          </UiActionButton>
        </div>
        <div class="min-w-0 flex-1">
          <HttpRequestName />
        </div>
        <HttpPanelActions />
      </div>
    </div>
    <div class="border-border flex items-center gap-1 border-b px-2 py-1">
      <HttpTransportSelect />
      <div class="min-w-0 flex-1">
        <HttpVariableInput
          v-model="currentDraft.url"
          :curl-import-disabled="!canImportCurl"
          :placeholder="i18n.t('spaces.http.editor.urlPlaceholder')"
          @paste-curl="(command) => onImportCurl(command)"
        />
      </div>
      <HttpCurlImportPopover
        :disabled="!canImportCurl"
        @import="onImportCurl"
      />
      <HttpRequestSaveButton />
      <HttpWebsocketConnectionAction v-if="isWebSocket" />
      <UiActionButton
        v-else-if="isExecuting"
        :aria-label="
          isStreaming
            ? i18n.t('spaces.http.sse.stop')
            : i18n.t('spaces.http.scripts.cancel')
        "
        :tooltip="
          isStreaming
            ? i18n.t('spaces.http.sse.stop')
            : i18n.t('spaces.http.scripts.cancel')
        "
        @click="isStreaming ? stopStream() : cancelRequest()"
      >
        <Square />
      </UiActionButton>
      <UiActionButton
        v-else
        :aria-label="i18n.t('spaces.http.editor.send')"
        :tooltip="i18n.t('spaces.http.editor.send')"
        shortcut="CommandOrControl+Enter"
        :disabled="
          isExecuting
            || !currentDraft.url
            || currentRequest.runtimeState !== 'ready'
        "
        @click="onSend"
      >
        <LoaderCircle
          v-if="isExecuting"
          class="animate-spin"
        />
        <Send v-else />
      </UiActionButton>
    </div>
    <UiAlert
      v-if="requestSaveError || saveError"
      variant="error"
      layout="panel"
    >
      {{
        i18n.t(
          conflict
            ? "spaces.http.runtime.conflict"
            : "spaces.http.runtime.saveError",
        )
      }}
    </UiAlert>
    <Tabs.Tabs
      v-model="activeTab"
      class="flex min-h-0 flex-1 flex-col gap-0"
    >
      <div class="flex min-w-0 shrink-0 items-center gap-2 px-2 py-1">
        <div class="scrollbar min-w-0 flex-1 overflow-x-auto">
          <Tabs.TabsList>
            <Tabs.TabsTrigger
              v-if="isWebSocket"
              value="message"
            >
              {{ i18n.t("spaces.http.websocket.message") }}
            </Tabs.TabsTrigger>
            <Tabs.TabsTrigger value="params">
              {{ i18n.t("spaces.http.editor.tabs.params") }}
              <span
                v-if="paramsCount"
                class="bg-muted text-muted-foreground ml-1 inline-flex h-4 min-w-4 items-center justify-center rounded px-1 text-[10px] font-medium tabular-nums"
              >
                {{ paramsCount }}
              </span>
            </Tabs.TabsTrigger>
            <Tabs.TabsTrigger value="headers">
              {{ i18n.t("spaces.http.editor.tabs.headers") }}
              <span
                v-if="headersCount"
                class="bg-muted text-muted-foreground ml-1 inline-flex h-4 min-w-4 items-center justify-center rounded px-1 text-[10px] font-medium tabular-nums"
              >
                {{ headersCount }}
              </span>
            </Tabs.TabsTrigger>
            <Tabs.TabsTrigger
              v-if="!isWebSocket"
              value="body"
            >
              {{ i18n.t("spaces.http.editor.tabs.body") }}
              <HttpTabCount
                v-if="
                  currentDraft.bodyType === 'multipart'
                    || currentDraft.bodyType === 'form-urlencoded'
                "
                :count="currentDraft.formData?.length ?? 0"
              />
              <span
                v-else-if="bodyIndicator"
                class="bg-muted text-muted-foreground ml-1 inline-flex h-4 items-center justify-center rounded px-1.5 text-[10px] font-medium"
              >
                {{ bodyIndicator }}
              </span>
            </Tabs.TabsTrigger>
            <Tabs.TabsTrigger value="auth">
              {{ i18n.t("spaces.http.editor.tabs.auth") }}
              <span
                v-if="authIndicator"
                class="bg-muted text-muted-foreground ml-1 inline-flex h-4 items-center justify-center rounded px-1.5 text-[10px] font-medium"
              >
                {{ authIndicator }}
              </span>
            </Tabs.TabsTrigger>
            <Tabs.TabsTrigger
              v-if="!isWebSocket"
              value="variables"
              :class="
                groupDirty.extractions && groupInvalid.extractions
                  ? 'text-destructive'
                  : ''
              "
            >
              {{ i18n.t("spaces.http.runtime.variables")
              }}{{ groupDirty.extractions ? " *" : "" }}
              <HttpTabCount :count="runtimeDraft.extractions.length" />
            </Tabs.TabsTrigger>
            <Tabs.TabsTrigger
              v-if="!isWebSocket"
              value="scripts"
            >
              {{ i18n.t("spaces.http.scripts.title") }}
            </Tabs.TabsTrigger>
            <Tabs.TabsTrigger
              v-if="!isWebSocket"
              value="assertions"
              :class="
                groupDirty.assertions && groupInvalid.assertions
                  ? 'text-destructive'
                  : ''
              "
            >
              {{ i18n.t("spaces.http.runtime.assertions")
              }}{{ groupDirty.assertions ? " *" : "" }}
              <HttpTabCount :count="runtimeDraft.assertions.length" />
            </Tabs.TabsTrigger>
            <Tabs.TabsTrigger value="description">
              {{ i18n.t("spaces.http.editor.tabs.description") }}
            </Tabs.TabsTrigger>
            <Tabs.TabsTrigger
              v-if="!isWebSocket"
              value="settings"
            >
              {{ i18n.t("spaces.http.editor.tabs.settings") }}
            </Tabs.TabsTrigger>
          </Tabs.TabsList>
        </div>
      </div>
      <div
        class="scrollbar min-h-0 flex-1 overflow-y-auto px-3 pt-2"
        :class="{
          'pb-2': ![
            'params',
            'headers',
            'body',
            'variables',
            'assertions',
          ].includes(activeTab),
        }"
      >
        <Tabs.TabsContent
          v-if="isWebSocket"
          value="message"
          class="h-full"
        >
          <HttpWebsocketComposer />
        </Tabs.TabsContent>
        <Tabs.TabsContent
          value="assertions"
          class="flex h-full min-h-0 flex-col"
        >
          <HttpRuntimeToolbar :show-hint="false" />
          <fieldset
            class="min-h-0 flex-1"
            :disabled="runtimeSaving || currentRequest.runtimeState !== 'ready'"
          >
            <HttpRequestAssertions
              :disabled="
                runtimeSaving || currentRequest.runtimeState !== 'ready'
              "
            />
          </fieldset>
        </Tabs.TabsContent>
        <Tabs.TabsContent
          value="variables"
          class="flex h-full min-h-0 flex-col"
        >
          <HttpRuntimeToolbar :show-hint="false" />
          <HttpRequestVariables />
        </Tabs.TabsContent>
        <Tabs.TabsContent
          value="params"
          class="h-full"
        >
          <HttpKeyValueTable
            v-model="currentDraft.query"
            bulk-edit
          />
        </Tabs.TabsContent>
        <Tabs.TabsContent
          value="headers"
          class="h-full"
        >
          <HttpKeyValueTable
            v-model="currentDraft.headers"
            bulk-edit
          />
        </Tabs.TabsContent>
        <Tabs.TabsContent
          value="body"
          class="h-full"
        >
          <HttpRequestBodyTab v-model="currentDraft" />
        </Tabs.TabsContent>
        <Tabs.TabsContent
          value="auth"
          class="h-full"
        >
          <HttpRequestAuthTab
            v-model="currentDraft"
            :parent-id="currentRequest.folderId"
            :request-id="currentRequest.id"
          />
        </Tabs.TabsContent>
        <Tabs.TabsContent
          value="scripts"
          class="h-full"
        >
          <HttpRequestScripts embedded />
        </Tabs.TabsContent>
        <Tabs.TabsContent
          v-if="!isWebSocket"
          value="settings"
        >
          <HttpRequestSettingsTab />
        </Tabs.TabsContent>
        <Tabs.TabsContent
          value="description"
          class="h-full"
        >
          <HttpRequestDescriptionTab
            :key="currentRequest.id"
            v-model="currentDraft"
          />
        </Tabs.TabsContent>
      </div>
    </Tabs.Tabs>
  </div>
</template>
