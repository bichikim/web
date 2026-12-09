import type {CompanionModel} from '../../companion/model-settings.js'
import type {UsagePage, UserLimit} from '../../companion/usage-settings.js'

export interface CompanionEnvironment {
  COMPANION_MODEL_PROVIDER?: string | undefined
  COMPANION_OPENAI_KEY?: string | undefined
  COMPANION_OPENAI_MODEL?: string | undefined
  COMPANION_OPENROUTER_KEY?: string | undefined
  COMPANION_OPENROUTER_MODEL?: string | undefined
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

export interface CompanionModelStore {
  readonly read: (signal: AbortSignal) => Promise<ReadonlyArray<CompanionModel> | null>
  readonly save: (
    priority: ReadonlyArray<CompanionModel> | null,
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

export interface CompanionOptions {
  readonly checkRateLimit?: CompanionRateLimitCheck
  readonly clientAddress: string
  readonly env: CompanionEnvironment
  readonly modelStore?: CompanionModelStore | undefined
  readonly quotaStore?: CompanionQuotaStore | undefined
  readonly rateLimit: CompanionRateLimit
}
