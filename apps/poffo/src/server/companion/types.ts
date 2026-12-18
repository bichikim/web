import type {CompanionModel} from '../../companion/model-settings.js'
import type {CloudCompactionPolicy} from '../../companion/compaction-policy.js'
import type {CompanionMemoryPage, MemoryCategory} from '../../companion/memory.js'
import type {UsagePage, UserLimit} from '../../companion/usage-settings.js'
import type {FishVoiceModel, VoiceSettings} from '../../companion/voice-settings.js'
import type {AdminVoiceCatalog, VoiceCatalogUpdate} from '../../companion/voice-catalog.js'
import type {conversationWrite} from '../../companion/conversation-archive.js'
import type {createPostgresConversationStore} from './postgres-conversation-store.js'
import type {createPostgresVoiceArchive} from './postgres-voice-archive.js'
import type {createPostgresSessionAdmission} from './postgres-session-admission.js'
import type {z} from 'zod'

export type ConversationWrite = z.infer<typeof conversationWrite>
export type CompanionConversationStore = ReturnType<typeof createPostgresConversationStore>
export type CompanionVoiceArchive = ReturnType<typeof createPostgresVoiceArchive>

export interface CompanionEnvironment {
  COMPANION_FISH_KEY?: string | undefined
  COMPANION_FISH_REFERENCE?: string | undefined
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
  weight?: number,
) => Promise<boolean>

export type CompanionRateLimitCheck = (
  key: string,
  limit: number,
  windowSeconds?: number,
  weight?: number,
) => Promise<{readonly allowed: boolean; readonly retryAfterSeconds?: number}>

export type CompanionCodeDelivery = (
  mailboxHash: string,
  addressHash: string,
) => Promise<
  | {readonly kind: 'send'; readonly finish: (delivered: boolean) => Promise<void>}
  | {
      readonly kind: 'recent_code' | 'delivery_pending' | 'limit'
      readonly retryAfterSeconds: number
    }
>

export interface CompanionOtpAdmission {
  readonly has: (token: string, email: string) => Promise<boolean>
  readonly issue: (email: string) => Promise<{readonly expires: Date; readonly token: string}>
}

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

export type SettleCompanionUsage = (apiSpent: number, unmeteredCancellation?: true) => Promise<void>

export interface CompanionQuotaStore {
  readonly list: (
    query: {readonly offset: number; readonly search: string},
    signal: AbortSignal,
  ) => Promise<UsagePage>
  readonly read: (userId: string | null, signal: AbortSignal) => Promise<CompanionUsageRecord>
  /** Reserve foreground usage by default, or background summary usage against the same balance. */
  readonly reserve: (
    userId: string,
    signal: AbortSignal,
    mode?: 'summary',
  ) => Promise<SettleCompanionUsage | null>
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

export interface CompanionMemoryBatch {
  readonly memories: readonly CompanionMemoryWrite[]
  readonly retirements: readonly CompanionMemoryRetirement[]
}

export interface CompanionSummaryCommit {
  readonly anchor: string
  readonly batch: CompanionMemoryBatch
  readonly previous: string | undefined
  readonly text: string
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
  readonly hasDueWrites: boolean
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
  readonly applyPending: (
    userId: string | undefined,
    signal: AbortSignal,
  ) => Promise<readonly CompanionPendingMemory[]>
  readonly recent: (
    userId: string,
    signal: AbortSignal,
  ) => Promise<readonly CompanionMemoryReference[]>
  readonly reconcile: (signal: AbortSignal) => Promise<void>
  readonly search: (
    userId: string,
    query: string,
    signal: AbortSignal,
  ) => Promise<CompanionMemorySearch>
}

export interface CompanionVoiceSlot {
  readonly model: FishVoiceModel
  readonly release: () => Promise<void>
}

export interface CompanionVoiceQueue {
  readonly acquire: (userId: string, signal: AbortSignal) => Promise<CompanionVoiceSlot | null>
  readonly read: (signal: AbortSignal) => Promise<VoiceSettings>
  readonly save: (settings: VoiceSettings, signal: AbortSignal) => Promise<void>
}

export interface CompanionVoiceCatalog {
  readonly read: (signal: AbortSignal) => Promise<AdminVoiceCatalog>
  readonly resolve: (
    selectedVoice: string | undefined,
    useLegacyDefault: boolean,
    signal: AbortSignal,
  ) => Promise<string | undefined>
  readonly update: (update: VoiceCatalogUpdate, signal: AbortSignal) => Promise<boolean>
}

export interface CompanionOptions {
  readonly checkRateLimit?: CompanionRateLimitCheck
  readonly clientAddress: string
  readonly codeDelivery?: CompanionCodeDelivery | undefined
  readonly conversationStore?: CompanionConversationStore | undefined
  readonly defer?: (work: Promise<void>) => void
  readonly env: CompanionEnvironment
  readonly fetch?: typeof fetch | undefined
  readonly memoryStore?: CompanionMemoryStore | undefined
  readonly modelStore?: CompanionModelStore | undefined
  readonly otpAdmission?: CompanionOtpAdmission | undefined
  readonly quotaStore?: CompanionQuotaStore | undefined
  readonly rateLimit: CompanionRateLimit
  readonly sessionAdmission?: ReturnType<typeof createPostgresSessionAdmission> | undefined
  readonly voiceArchive?: CompanionVoiceArchive | undefined
  readonly voiceCatalog?: CompanionVoiceCatalog | undefined
  readonly voiceQueue?: CompanionVoiceQueue | undefined
}
