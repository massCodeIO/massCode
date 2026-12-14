import type {
  HttpImportFile,
  HttpImportInput,
  HttpImportPersistSummary,
  HttpImportPreview,
  HttpImportResult,
  HttpImportSelection,
} from './types'
import { parseCurlFiles, parseCurlText } from './curl'
import { validateImportFiles } from './limits'
import { parseOpenApiFiles } from './openapi'
import { parseOpenCollectionFiles } from './opencollection'
import { persistHttpImportResult } from './persist'
import { parsePostmanFiles } from './postman'
import { expandZipFiles } from './zip'

const PREVIEW_SAMPLE_LIMIT = 20

function normalizeImportInput(input: HttpImportInput): {
  curl?: string
  files: HttpImportFile[]
} {
  if (Array.isArray(input))
    return { files: input }

  return {
    curl: input.curl,
    files: input.files ?? [],
  }
}

export async function previewHttpImport(
  input: HttpImportInput,
): Promise<HttpImportPreview> {
  const result = await parseHttpImportInput(input)

  return {
    collections: result.collections.map((collection, index) => ({
      folders: collection.folders.length,
      index,
      name: collection.name,
      requests: collection.requests.length,
      sampleRequests: collection.requests
        .slice(0, PREVIEW_SAMPLE_LIMIT)
        .map(request => ({
          method: request.method,
          name: request.name,
          url: request.url,
        })),
      runtime: collection.requests
        .filter(request => request.runtime)
        .map(request => ({
          name: request.name,
          assertions: request.runtime?.assertions.length ?? 0,
          scripts: request.scriptStatus ?? 'none',
        })),
    })),
    environments: result.environments.map((environment, index) => ({
      index,
      name: environment.name,
      variables: Object.keys(environment.variables).length,
    })),
    warnings: result.warnings,
  }
}

export async function applyHttpImport(
  input: HttpImportInput,
  selection: HttpImportSelection,
): Promise<HttpImportPersistSummary> {
  return persistHttpImportResult(await parseHttpImportInput(input), selection)
}

export async function parseHttpImportFiles(
  files: HttpImportFile[],
): Promise<HttpImportResult> {
  return parseHttpImportInput({ files })
}

export async function parseHttpImportInput(
  input: HttpImportInput,
): Promise<HttpImportResult> {
  const { files, curl } = normalizeImportInput(input)
  const hasFiles = files.length > 0
  const hasCurl = typeof curl === 'string' && curl.trim().length > 0

  if (!hasFiles && !hasCurl)
    throw new Error('spaces.http.import.curlErrors.empty')

  const collections: HttpImportResult['collections'] = []
  const environments: HttpImportResult['environments'] = []
  const warnings: HttpImportResult['warnings'] = []

  if (hasFiles) {
    validateImportFiles(files)
    const expandedFiles = await expandZipFiles(files)
    validateImportFiles(expandedFiles)
    const postman = parsePostmanFiles(expandedFiles)
    const openCollection = parseOpenCollectionFiles(expandedFiles)
    const openApi = parseOpenApiFiles(expandedFiles)
    const curlFiles = parseCurlFiles(expandedFiles)

    collections.push(
      ...postman.collections,
      ...openCollection.collections,
      ...openApi.collections,
      ...curlFiles.collections,
    )
    environments.push(
      ...postman.environments,
      ...openCollection.environments,
      ...openApi.environments,
    )
    warnings.push(
      ...postman.warnings,
      ...openCollection.warnings,
      ...openApi.warnings,
      ...curlFiles.warnings,
    )
  }

  if (hasCurl) {
    const parsedCurl = parseCurlText(curl!)
    collections.push(...parsedCurl.collections)
    warnings.push(...parsedCurl.warnings)
  }

  if (
    collections.reduce(
      (count, collection) => count + collection.requests.length,
      0,
    ) > 1000
  ) {
    throw new Error('spaces.http.import.runtimeWarnings.fileLimit')
  }

  return { collections, environments, warnings }
}

export { parseCurlCommandList, parseCurlFiles, parseCurlText } from './curl'
export type {
  HttpImportFile,
  HttpImportInput,
  HttpImportPersistSummary,
  HttpImportPreview,
  HttpImportPreviewSampleRequest,
  HttpImportResult,
  HttpImportSelection,
  HttpImportWarning,
} from './types'
