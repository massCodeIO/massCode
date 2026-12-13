import type { ImportReporter } from './importResult'
import { createImportResultSession } from './importResult'

export type HttpImportDialogTab = 'files' | 'curl'

const resultSession = createImportResultSession()
const importDialogOpening = ref(0)
const isHttpImportDialogOpen = ref(false)
const importDialogTab = ref<HttpImportDialogTab>('files')

export function useHttpImportDialog() {
  function openHttpImportDialog(
    reporter?: ImportReporter,
    isCurrent?: () => boolean,
    options?: { tab?: HttpImportDialogTab },
  ) {
    resultSession.open(reporter, isCurrent)
    importDialogTab.value = options?.tab ?? 'files'
    importDialogOpening.value++
    isHttpImportDialogOpen.value = true
  }

  return {
    importDialogOpening,
    importDialogTab,
    canContinueImport: resultSession.canContinue,
    beginImportApply: resultSession.beginApply,
    captureImportResult: resultSession.capture,
    closeImportResult: resultSession.close,
    isHttpImportDialogOpen,
    openHttpImportDialog,
  }
}
