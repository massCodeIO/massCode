<script setup lang="ts">
import type {
  HttpImportApplyResponse,
  HttpImportPreviewResponse,
} from '@/services/api/generated'
import { Button } from '@/components/ui/shadcn/button'
import * as Dialog from '@/components/ui/shadcn/dialog'
import * as Tabs from '@/components/ui/shadcn/tabs'
import { markPersistedStorageMutation, useSonner } from '@/composables'
import { importCounts } from '@/composables/importResult'
import { useHttpImportDialog } from '@/composables/useHttpImportDialog'
import { i18n } from '@/electron'
import { api } from '@/services/api'
import { extractHttpImportErrorMessage } from './curlImport'

interface ImportDialogFile {
  name: string
  content: string
  encoding?: 'text' | 'base64'
}

const emit = defineEmits<{
  imported: []
}>()
const open = defineModel<boolean>('open', { required: true })
const {
  captureImportResult,
  beginImportApply,
  importDialogOpening,
  importDialogTab,
  canContinueImport,
  closeImportResult,
} = useHttpImportDialog()
watch(open, (value) => {
  if (!value)
    closeImportResult()
})

const fileInputRef = ref<HTMLInputElement>()
const curlPanelRef = ref<{ focus?: () => void }>()
const files = ref<ImportDialogFile[]>([])
const curlText = ref('')
const preview = ref<HttpImportPreviewResponse | null>(null)
const lastSummary = ref<HttpImportApplyResponse | null>(null)
const errorMessage = ref('')
const isPreviewing = ref(false)
const isApplying = ref(false)
const isDraggingOver = ref(false)
let previewToken = 0

const { sonner } = useSonner()

const hasCurlFileSelected = computed(() =>
  files.value.some(file => /\.(?:curl|sh|txt)$/i.test(file.name)),
)

const hasImportableItems = computed(() => {
  if (!preview.value)
    return false

  return (
    preview.value.collections.length > 0
    || preview.value.environments.length > 0
  )
})

const totalRequests = computed(
  () =>
    preview.value?.collections.reduce(
      (total, collection) => total + collection.requests,
      0,
    ) ?? 0,
)

function resetDialog() {
  previewToken += 1
  isApplying.value = false
  isPreviewing.value = false
  files.value = []
  curlText.value = ''
  preview.value = null
  lastSummary.value = null
  errorMessage.value = ''
  if (fileInputRef.value) {
    fileInputRef.value.value = ''
  }
}
watch(open, (isOpen) => {
  if (!isOpen)
    resetDialog()
})
watch(importDialogOpening, resetDialog)
watch(importDialogTab, () => {
  previewToken += 1
  isPreviewing.value = false
  preview.value = null
  lastSummary.value = null
  errorMessage.value = ''
})
watch([open, importDialogTab], async ([isOpen, tab]) => {
  if (!isOpen || tab !== 'curl')
    return
  await nextTick()
  curlPanelRef.value?.focus?.()
})
watch(curlText, () => {
  if (importDialogTab.value !== 'curl')
    return
  previewToken += 1
  isPreviewing.value = false
  preview.value = null
  lastSummary.value = null
  errorMessage.value = ''
})

function openFilePicker() {
  fileInputRef.value?.click()
}

function isZipFile(file: File): boolean {
  return file.name.toLowerCase().endsWith('.zip')
}

function getImportFileName(file: File): string {
  return (
    (file as File & { webkitRelativePath?: string }).webkitRelativePath
    || file.name
  )
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer)
  const chunkSize = 0x8000
  const chunks: string[] = []

  for (let index = 0; index < bytes.length; index += chunkSize) {
    chunks.push(
      String.fromCharCode(...bytes.subarray(index, index + chunkSize)),
    )
  }

  return btoa(chunks.join(''))
}

async function readFile(file: File): Promise<ImportDialogFile> {
  if (isZipFile(file)) {
    return {
      content: arrayBufferToBase64(await file.arrayBuffer()),
      encoding: 'base64',
      name: getImportFileName(file),
    }
  }

  return {
    content: await file.text(),
    name: getImportFileName(file),
  }
}

async function previewFiles(selectedFiles: File[]) {
  const report = captureImportResult()
  if (!selectedFiles.length)
    return

  const ownToken = ++previewToken
  errorMessage.value = ''
  lastSummary.value = null
  isPreviewing.value = true
  try {
    if (
      selectedFiles.length > 1000
      || selectedFiles.reduce((size, file) => size + file.size, 0)
      > 16 * 1024 * 1024
    ) {
      throw new Error(i18n.t('spaces.http.import.runtimeWarnings.fileLimit'))
    }
    const selected = await Promise.all(selectedFiles.map(readFile))
    if (!report.isCurrent() || ownToken !== previewToken)
      return
    files.value = selected
    const { data } = await api.httpImport.postHttpImportPreview({
      files: files.value,
    })
    if (!report.isCurrent() || ownToken !== previewToken)
      return
    preview.value = data
    report('previewed', {
      collections: data.collections.length,
      environments: data.environments.length,
    })
  }
  catch (error) {
    if (!report.isCurrent() || ownToken !== previewToken)
      return
    preview.value = null
    report('failed')
    errorMessage.value = await extractHttpImportErrorMessage(error)
  }
  finally {
    if (report.isCurrent() && ownToken === previewToken)
      isPreviewing.value = false
  }
}

async function previewCurl() {
  const report = captureImportResult()
  if (!curlText.value.trim())
    return

  const ownToken = ++previewToken
  errorMessage.value = ''
  lastSummary.value = null
  isPreviewing.value = true
  try {
    const { data } = await api.httpImport.postHttpImportPreview({
      curl: curlText.value,
    })
    if (!report.isCurrent() || ownToken !== previewToken)
      return
    preview.value = data
    report('previewed', {
      collections: data.collections.length,
      environments: data.environments.length,
    })
  }
  catch (error) {
    if (!report.isCurrent() || ownToken !== previewToken)
      return
    preview.value = null
    report('failed')
    errorMessage.value = await extractHttpImportErrorMessage(error)
  }
  finally {
    if (report.isCurrent() && ownToken === previewToken)
      isPreviewing.value = false
  }
}

async function onFilesSelected(event: Event) {
  const input = event.target as HTMLInputElement
  await previewFiles(Array.from(input.files ?? []))
}

async function onDrop(event: DragEvent) {
  isDraggingOver.value = false
  await previewFiles(Array.from(event.dataTransfer?.files ?? []))
}

async function applyImport() {
  if (!canContinueImport())
    return
  const isCurlMode = importDialogTab.value === 'curl'
  const hasPayload = isCurlMode
    ? Boolean(curlText.value.trim())
    : files.value.length > 0
  if (!hasPayload || !preview.value)
    return

  const application = beginImportApply()
  if (!application)
    return
  errorMessage.value = ''
  isApplying.value = true
  try {
    markPersistedStorageMutation()
    const { data } = await api.httpImport.postHttpImportApply(
      isCurlMode ? { curl: curlText.value } : { files: files.value },
    )
    application.report('applied', importCounts(data), {
      items: data.warnings.map(warning => ({
        source: warning.source,
        message: i18n.t(warning.message, { defaultValue: warning.message }),
      })),
      count: data.warnings.length,
      truncated: false,
    })
    if (!application.isCurrent())
      return
    lastSummary.value = data
    sonner({
      message: i18n.t('spaces.http.import.imported', {
        collections: data.collections,
        requests: data.requests,
      }),
      type: 'success',
    })
    emit('imported')
    open.value = false
  }
  catch (error) {
    application.report('failed')
    if (!application.isCurrent())
      return
    errorMessage.value = await extractHttpImportErrorMessage(error)
  }
  finally {
    if (application.isCurrent())
      isApplying.value = false
  }
}
</script>

<template>
  <Dialog.Dialog v-model:open="open">
    <Dialog.DialogContent
      class="grid max-h-[calc(100dvh-4rem)] grid-rows-[auto_minmax(0,1fr)_auto] gap-4 overflow-hidden sm:max-w-xl"
      @open-auto-focus="(e) => e.preventDefault()"
      @close-auto-focus="(e) => e.preventDefault()"
    >
      <Dialog.DialogHeader class="space-y-1.5 pr-8">
        <Dialog.DialogTitle class="text-base leading-6">
          {{ i18n.t("spaces.http.import.title") }}
        </Dialog.DialogTitle>
        <Dialog.DialogDescription class="max-w-[46rem] text-xs leading-5">
          {{ i18n.t("spaces.http.import.description") }}
        </Dialog.DialogDescription>
      </Dialog.DialogHeader>

      <div
        class="scrollbar -my-1 -mr-2 -ml-1 min-h-0 space-y-3 overflow-x-hidden overflow-y-auto py-1 pr-2 pl-1"
      >
        <Tabs.Tabs
          v-model="importDialogTab"
          class="space-y-3"
        >
          <Tabs.TabsList class="w-full">
            <Tabs.TabsTrigger
              value="files"
              :disabled="isPreviewing || isApplying"
              class="flex-1"
            >
              {{ i18n.t("spaces.http.import.tabs.files") }}
            </Tabs.TabsTrigger>
            <Tabs.TabsTrigger
              value="curl"
              :disabled="isPreviewing || isApplying"
              class="flex-1"
            >
              {{ i18n.t("spaces.http.import.tabs.curl") }}
            </Tabs.TabsTrigger>
          </Tabs.TabsList>

          <Tabs.TabsContent
            value="files"
            class="mt-0"
          >
            <input
              ref="fileInputRef"
              type="file"
              accept=".json,.yaml,.yml,.zip,.curl,.sh,.txt,application/json,application/yaml,application/x-yaml,application/zip,application/x-zip-compressed,text/plain"
              multiple
              class="hidden"
              @change="onFilesSelected"
            >

            <button
              type="button"
              class="border-border bg-muted/20 hover:bg-muted/30 focus-visible:ring-ring w-full rounded-md border border-dashed p-3 text-left transition-colors focus:outline-hidden focus-visible:ring-2 focus-visible:ring-offset-2"
              :class="isDraggingOver ? 'border-primary bg-muted/40' : ''"
              :disabled="isPreviewing || isApplying"
              @click="openFilePicker"
              @dragenter.prevent="isDraggingOver = true"
              @dragover.prevent="isDraggingOver = true"
              @dragleave.prevent="isDraggingOver = false"
              @drop.prevent="onDrop"
            >
              <div class="flex items-center justify-between gap-4">
                <div class="min-w-0 space-y-1">
                  <UiText
                    as="div"
                    variant="sm"
                    weight="medium"
                  >
                    {{ i18n.t("spaces.http.import.formats") }}
                  </UiText>
                  <UiText
                    as="p"
                    variant="xs"
                    muted
                    class="max-w-[32rem]"
                  >
                    {{ i18n.t("spaces.http.import.fileHint") }}
                  </UiText>
                </div>
                <Button
                  variant="outline"
                  class="shrink-0"
                  :disabled="isPreviewing || isApplying"
                  @click.stop="openFilePicker"
                >
                  {{ i18n.t("spaces.http.import.chooseFiles") }}
                </Button>
              </div>
            </button>
          </Tabs.TabsContent>

          <Tabs.TabsContent
            value="curl"
            class="mt-0"
          >
            <HttpImportCurlPanel
              ref="curlPanelRef"
              v-model="curlText"
              :disabled="isPreviewing || isApplying"
              @preview="previewCurl"
            />
          </Tabs.TabsContent>
        </Tabs.Tabs>

        <div
          v-if="isPreviewing"
          class="text-muted-foreground text-xs"
        >
          {{ i18n.t("spaces.http.import.previewing") }}
        </div>

        <div
          v-if="preview"
          class="space-y-3"
        >
          <div class="grid grid-cols-3 gap-2">
            <div class="border-border rounded-md border px-3 py-2">
              <UiText
                as="div"
                variant="xs"
                muted
                weight="medium"
              >
                {{ i18n.t("spaces.http.import.collections") }}
              </UiText>
              <UiText
                as="div"
                variant="lg"
                weight="semibold"
              >
                {{ preview.collections.length }}
              </UiText>
            </div>
            <div class="border-border rounded-md border px-3 py-2">
              <UiText
                as="div"
                variant="xs"
                muted
                weight="medium"
              >
                {{ i18n.t("spaces.http.import.requests") }}
              </UiText>
              <UiText
                as="div"
                variant="lg"
                weight="semibold"
              >
                {{ totalRequests }}
              </UiText>
            </div>
            <div class="border-border rounded-md border px-3 py-2">
              <UiText
                as="div"
                variant="xs"
                muted
                weight="medium"
              >
                {{ i18n.t("spaces.http.import.environments") }}
              </UiText>
              <UiText
                as="div"
                variant="lg"
                weight="semibold"
              >
                {{ preview.environments.length }}
              </UiText>
            </div>
          </div>

          <div
            v-if="preview.collections.length"
            class="space-y-1"
          >
            <UiText
              as="div"
              variant="xs"
              muted
              weight="medium"
            >
              {{ i18n.t("spaces.http.import.collections") }}
            </UiText>
            <div
              class="border-border divide-border scrollbar max-h-28 overflow-y-auto rounded-md border"
            >
              <div
                v-for="collection in preview.collections"
                :key="collection.index"
                class="px-3 py-1"
              >
                <div class="flex min-h-6 items-center justify-between gap-3">
                  <UiText
                    as="div"
                    variant="xs"
                    weight="medium"
                    class="truncate"
                  >
                    {{ collection.name }}
                  </UiText>
                  <UiText
                    as="div"
                    variant="xs"
                    muted
                    class="shrink-0"
                  >
                    {{
                      i18n.t("spaces.http.import.collectionMeta", {
                        folders: collection.folders,
                        requests: collection.requests,
                      })
                    }}
                  </UiText>
                </div>
                <div
                  v-if="collection.sampleRequests?.length && (importDialogTab === 'curl' || hasCurlFileSelected)"
                  class="mt-1 space-y-1 border-t pt-1"
                >
                  <div
                    v-for="(sample, sampleIndex) in collection.sampleRequests"
                    :key="`${collection.index}-${sampleIndex}`"
                    class="flex items-center gap-2"
                  >
                    <HttpMethodBadge
                      :method="sample.method"
                      compact
                      class="w-10 shrink-0 text-left"
                    />
                    <UiText
                      as="span"
                      variant="xs"
                      mono
                      muted
                      class="min-w-0 flex-1 truncate"
                    >
                      {{ sample.url }}
                    </UiText>
                  </div>
                  <UiText
                    v-if="collection.requests > collection.sampleRequests.length"
                    as="div"
                    variant="xs"
                    muted
                    class="pt-0.5"
                  >
                    {{
                      i18n.t("spaces.http.import.moreRequests", {
                        count: collection.requests - collection.sampleRequests.length,
                      })
                    }}
                  </UiText>
                </div>
              </div>
            </div>
          </div>

          <div
            v-if="preview.environments.length"
            class="space-y-1"
          >
            <UiText
              as="div"
              variant="xs"
              muted
              weight="medium"
            >
              {{ i18n.t("spaces.http.import.environments") }}
            </UiText>
            <div
              class="border-border divide-border scrollbar max-h-28 overflow-y-auto rounded-md border"
            >
              <div
                v-for="environment in preview.environments"
                :key="environment.index"
                class="flex min-h-6 items-center justify-between gap-3 px-3 py-0.5"
              >
                <UiText
                  as="div"
                  variant="xs"
                  weight="medium"
                  class="truncate"
                >
                  {{ environment.name }}
                </UiText>
                <UiText
                  as="div"
                  variant="xs"
                  muted
                  class="shrink-0"
                >
                  {{
                    i18n.t("spaces.http.import.variablesMeta", {
                      variables: environment.variables,
                    })
                  }}
                </UiText>
              </div>
            </div>
            <UiText
              as="p"
              variant="xs"
              muted
            >
              {{ i18n.t("spaces.http.import.plainTextNotice") }}
            </UiText>
          </div>

          <HttpImportRuntimePreview :collections="preview.collections" />

          <UiAlert
            v-if="preview.warnings.length"
            variant="warning"
            :title="i18n.t('spaces.http.import.warnings')"
          >
            <ul class="scrollbar max-h-28 space-y-1 overflow-y-auto">
              <li
                v-for="(warning, index) in preview.warnings"
                :key="`${warning.source}-${index}`"
              >
                <span class="font-medium">{{ warning.source }}</span>:
                {{ i18n.t(warning.message, { defaultValue: warning.message }) }}
              </li>
            </ul>
          </UiAlert>
        </div>

        <div
          v-if="lastSummary"
          class="text-muted-foreground text-xs"
        >
          {{
            i18n.t("spaces.http.import.createdFolders", {
              names: lastSummary.createdCollectionNames.join(", "),
            })
          }}
        </div>

        <UiAlert
          v-if="errorMessage"
          variant="error"
          layout="card"
        >
          {{ errorMessage }}
        </UiAlert>
      </div>

      <Dialog.DialogFooter class="border-border shrink-0 gap-2 border-t pt-4">
        <Button
          variant="outline"
          :disabled="isApplying"
          @click="open = false"
        >
          {{ i18n.t("action.close") }}
        </Button>
        <Button
          :disabled="!hasImportableItems || isApplying || isPreviewing"
          @click="applyImport"
        >
          {{
            isApplying
              ? i18n.t("spaces.http.import.importing")
              : i18n.t("spaces.http.import.import")
          }}
        </Button>
      </Dialog.DialogFooter>
    </Dialog.DialogContent>
  </Dialog.Dialog>
</template>
