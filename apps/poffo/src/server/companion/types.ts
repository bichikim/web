import type {CompanionModel} from '../../companion/model-settings.js'
import type {CloudCompactionPolicy} from '../../companion/compaction-policy.js'
import type {CompanionMemoryPage, MemoryCategory} from '../../companion/memory.js'
import type {UsagePage, UserLimit} from '../../companion/usage-settings.js'

export interface CompanionEnvironment {
  COMPANION_MODEL_PROVIDER?: string | undefined
  COMPANION_OPENAI_KEY?: string | undefined
  COMPANION_OPENAI_MODEL?: string | undefined
  COMPANION_OPENROUTER_KEY?: string | undefined
  COMPANION_OPENROUTER_MODEL?: string | undefined
  CRON_SECRET?: string | undefined
  NEON_AUTH_BASE_URL?: string | undefined
}

export type CompanionRateLimit = (
  key: string,
  limit: number,
  windowSeconds?: number,
) => Promise<boolean>

export type CompanionRateLimitCheck = (
  key: string,
  limit: number,
  windowSeconds?: number,
) => Promise<{readonly allowed: boolean; readonly retryAfterSeconds?: number}>

export interface CompanionModelConfiguration {
  readonly compaction: CloudCompactionPolicy | null
  readonly priority: ReadonlyArray<CompanionModel> | null
}

export interface CompanionModelStore {
  readonly read: (signal: AbortSignal) => Promise<CompanionModelConfiguration>
  readonly save: (
    priority: ReadonlyArray<CompanionModel> | null,
    signal: AbortSignal,
  ) => Promise<void>
  readonly saveCompaction: (
    policy: CloudCompactionPolicy | null,
    signal: AbortSignal,
  ) => Promise<void>
}

export interface CompanionUsageRecord {
  readonly defaultLimit: number
  readonly override: UserLimit | null
  readonly used: number
}

export interface CompanionQuotaStore {
  readonly list: (
    query: {readonly offset: number; readonly search: string},
    signal: AbortSignal,
  ) => Promise<UsagePage>
  readonly read: (userId: string | null, signal: AbortSignal) => Promise<CompanionUsageRecord>
  readonly reserve: (userId: string, signal: AbortSignal) => Promise<boolean>
  readonly saveDefault: (limit: number, signal: AbortSignal) => Promise<void>
  readonly saveUser: (userId: string, limit: UserLimit | null, signal: AbortSignal) => Promise<void>
}

export interface CompanionMemoryFact {
  readonly category: MemoryCategory
  readonly key: string
  readonly text: string
}

export interface CompanionMemoryVersion {
  readonly id: string
  readonly sourceId: string
}

export interface CompanionMemoryReference extends CompanionMemoryFact, CompanionMemoryVersion {}

export interface CompanionMemoryRetirement extends CompanionMemoryVersion {
  readonly keep: CompanionMemoryVersion | null
}

export interface CompanionMemoryWrite extends CompanionMemoryFact {
  readonly evidence: string
  readonly observedAt: number
  readonly sourceId: string
}

export interface CompanionPendingMemory {
  readonly id: string
  readonly sourceId: string
  readonly text: string
  readonly userId: string
}

export interface CompanionMemoryEmbedding extends CompanionPendingMemory {
  readonly embedding: readonly number[]
}

export interface CompanionMemorySearch {
  readonly hasVectors: boolean
  readonly matches: readonly CompanionMemoryFact[]
}

export interface CompanionMemoryStore {
  readonly delete: (userId: string, id: string, signal: AbortSignal) => Promise<void>
  readonly index: (
    memories: readonly CompanionMemoryEmbedding[],
    signal: AbortSignal,
  ) => Promise<void>
  readonly list: (
    userId: string,
    before: string | null,
    signal: AbortSignal,
  ) => Promise<CompanionMemoryPage>
  readonly nearest: (
    userId: string,
    embedding: readonly number[],
    signal: AbortSignal,
  ) => Promise<readonly CompanionMemoryFact[]>
  readonly pending: (signal: AbortSignal) => Promise<readonly CompanionPendingMemory[]>
  readonly recent: (
    userId: string,
    signal: AbortSignal,
  ) => Promise<readonly CompanionMemoryReference[]>
  readonly reconcile: (signal: AbortSignal) => Promise<void>
  readonly save: (
    userId: string,
    memories: readonly CompanionMemoryWrite[],
    signal: AbortSignal,
    retirements?: readonly CompanionMemoryRetirement[],
  ) => Promise<readonly CompanionPendingMemory[]>
  readonly search: (
    userId: string,
    query: string,
    signal: AbortSignal,
  ) => Promise<CompanionMemorySearch>
}

export interface CompanionOptions {
  readonly checkRateLimit?: CompanionRateLimitCheck
  readonly clientAddress: string
  readonly env: CompanionEnvironment
  readonly memoryStore?: CompanionMemoryStore | undefined
  readonly modelStore?: CompanionModelStore | undefined
  readonly quotaStore?: CompanionQuotaStore | undefined
  readonly rateLimit: CompanionRateLimit
}
