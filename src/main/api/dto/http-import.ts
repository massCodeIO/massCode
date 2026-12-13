import Elysia, { t } from 'elysia'
import {
  httpAuth,
  httpBodyType,
  httpFormDataEntry,
  httpHeaderEntry,
  httpMethod,
  httpQueryEntry,
} from './http-requests'

const httpImportFile = t.Object({
  content: t.String(),
  encoding: t.Optional(t.Union([t.Literal('text'), t.Literal('base64')])),
  name: t.String(),
})

const httpImportWarning = t.Object({
  message: t.String(),
  source: t.String(),
})

const httpImportPreviewSampleRequest = t.Object({
  method: httpMethod,
  name: t.String(),
  url: t.String(),
})

const httpImportPreviewCollection = t.Object({
  folders: t.Number(),
  index: t.Number(),
  name: t.String(),
  requests: t.Number(),
  sampleRequests: t.Optional(t.Array(httpImportPreviewSampleRequest)),
  runtime: t.Array(
    t.Object({
      name: t.String(),
      assertions: t.Number(),
      scripts: t.Union([
        t.Literal('none'),
        t.Literal('converted'),
        t.Literal('blocked'),
      ]),
    }),
  ),
})

const httpImportPreviewEnvironment = t.Object({
  index: t.Number(),
  name: t.String(),
  variables: t.Number(),
})

const httpImportPreviewInput = t.Object({
  curl: t.Optional(t.String()),
  files: t.Optional(t.Array(httpImportFile)),
})

const httpImportApplyInput = t.Object({
  curl: t.Optional(t.String()),
  files: t.Optional(t.Array(httpImportFile)),
  selectedCollectionIndexes: t.Optional(t.Array(t.Number())),
  selectedEnvironmentIndexes: t.Optional(t.Array(t.Number())),
})

const httpImportPreviewResponse = t.Object({
  collections: t.Array(httpImportPreviewCollection),
  environments: t.Array(httpImportPreviewEnvironment),
  warnings: t.Array(httpImportWarning),
})

const httpImportApplyResponse = t.Object({
  collections: t.Number(),
  createdCollectionNames: t.Array(t.String()),
  environments: t.Number(),
  folders: t.Number(),
  requests: t.Number(),
  warnings: t.Array(httpImportWarning),
})

const httpImportParseCurlInput = t.Object({
  command: t.String(),
})

const httpImportCurlRequest = t.Object({
  auth: httpAuth,
  body: t.Union([t.String(), t.Null()]),
  bodyType: httpBodyType,
  formData: t.Array(httpFormDataEntry),
  headers: t.Array(httpHeaderEntry),
  method: httpMethod,
  name: t.String(),
  query: t.Array(httpQueryEntry),
  url: t.String(),
})

const httpImportParseCurlResponse = t.Object({
  requests: t.Array(httpImportCurlRequest),
  warnings: t.Array(httpImportWarning),
})

export const httpImportDTO = new Elysia().model({
  httpImportApplyInput,
  httpImportApplyResponse,
  httpImportParseCurlInput,
  httpImportParseCurlResponse,
  httpImportPreviewInput,
  httpImportPreviewResponse,
})

export type HttpImportPreviewInput = typeof httpImportPreviewInput.static
export type HttpImportApplyInput = typeof httpImportApplyInput.static
export type HttpImportPreviewResponse = typeof httpImportPreviewResponse.static
export type HttpImportApplyResponse = typeof httpImportApplyResponse.static
export type HttpImportParseCurlInput = typeof httpImportParseCurlInput.static
export type HttpImportParseCurlResponse =
  typeof httpImportParseCurlResponse.static
