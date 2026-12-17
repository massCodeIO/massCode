import type { HttpExecuteRequest, HttpMethod } from '../../../src/main/types/http'
import type { HttpCollectionConfig } from '../../../src/shared/httpCollection'
import type { GraphqlResponseState } from '../../../src/shared/httpGraphql'
import type { HttpRuntime, HttpRuntimeResult } from '../../../src/shared/httpRuntime'

export interface CliSecretMapping {
  name: string
  envVar: string
}

export interface CliHttpRunOptions {
  collection: string
  vaultPath: string
  envName?: string
  secrets: CliSecretMapping[]
  continueOnFailure: boolean
  insecure: boolean
  timeoutMs?: number
  json: boolean
}

export interface PreparedCliHttpStep {
  requestId: number
  name: string
  folderPath: string
  request: HttpExecuteRequest
  requestRuntime: HttpRuntime
  runtime: HttpRuntime
  collectionConfig?: HttpCollectionConfig
}

export interface PreparedCliHttpRun {
  collection: string
  folderId: number
  folderName: string
  environmentName: string | null
  environmentVariables: Record<string, string>
  secretVariables: Record<string, string>
  secretValues: string[]
  steps: PreparedCliHttpStep[]
}

export type CliHttpRunStepState = 'passed' | 'failed' | 'skipped'

export interface CliHttpRunStepReport {
  requestId: number
  name: string
  folderPath: string
  method: HttpMethod
  state: CliHttpRunStepState
  status: number | null
  durationMs: number | null
  graphql?: GraphqlResponseState
  error?: string
  assertions: HttpRuntimeResult[]
  extractions: HttpRuntimeResult[]
}

export interface CliHttpRunReport {
  version: 1
  state: 'passed' | 'failed'
  collection: string
  environment: string | null
  durationMs: number
  summary: {
    total: number
    passed: number
    failed: number
    skipped: number
  }
  steps: CliHttpRunStepReport[]
}
