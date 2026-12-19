import {waitUntil} from '@vercel/functions'
import {handleCompanionRequest} from './handle-companion-request.js'
import {createPostgresConversationStore} from './postgres-conversation-store.js'
import {createPostgresMemoryStore} from './postgres-memory-store.js'
import {createPostgresModelStore} from './postgres-model-store.js'
import {createPostgresOtpAdmission} from './postgres-otp-admission.js'
import {createPostgresOtpDispatch} from './postgres-otp-dispatch.js'
import {createPostgresQuotaStore} from './postgres-quota-store.js'
import {createPostgresRateLimit} from './postgres-rate-limit.js'
import {createPostgresSessionAdmission} from './postgres-session-admission.js'
import {createPostgresVoiceCatalog} from './postgres-voice-catalog.js'
import {createPostgresVoiceArchive} from './postgres-voice-archive.js'
import {createPostgresVoiceQueue} from './postgres-voice-queue.js'
import type {
  CompanionConversationStore,
  CompanionMemoryStore,
  CompanionModelStore,
  CompanionOtpAdmission,
  CompanionOtpDispatch,
  CompanionQuotaStore,
  CompanionRateLimit,
  CompanionRateLimitCheck,
  CompanionVoiceCatalog,
  CompanionVoiceQueue,
} from './types.js'

let rateLimit: CompanionRateLimitCheck | undefined
let conversationStore: CompanionConversationStore | undefined
let modelStore: CompanionModelStore | undefined
let memoryStore: CompanionMemoryStore | undefined
let quotaStore: CompanionQuotaStore | undefined
let otpDispatch: CompanionOtpDispatch | undefined
let otpAdmission: CompanionOtpAdmission | undefined
let voiceQueue: CompanionVoiceQueue | undefined
let voiceCatalog: CompanionVoiceCatalog | undefined
let voiceArchive: ReturnType<typeof createPostgresVoiceArchive> | undefined
let sessionAdmission: ReturnType<typeof createPostgresSessionAdmission> | undefined

const checkRateLimit: CompanionRateLimitCheck = (...args) => {
  rateLimit ??= createPostgresRateLimit(process.env.DATABASE_URL)
  return rateLimit(...args)
}
const limitRequest: CompanionRateLimit = async (...args) => (await checkRateLimit(...args)).allowed

export default {
  fetch(request: Request): Promise<Response> {
    const {env} = process
    if (env.DATABASE_URL) {
      otpDispatch ??= createPostgresOtpDispatch(env.DATABASE_URL)
      conversationStore ??= createPostgresConversationStore(env.DATABASE_URL)
      memoryStore ??= createPostgresMemoryStore(env.DATABASE_URL)
      modelStore ??= createPostgresModelStore(env.DATABASE_URL)
      otpAdmission ??= createPostgresOtpAdmission(env.DATABASE_URL)
      quotaStore ??= createPostgresQuotaStore(env.DATABASE_URL)
      sessionAdmission ??= createPostgresSessionAdmission(env.DATABASE_URL)
      voiceQueue ??= createPostgresVoiceQueue(env.DATABASE_URL)
      voiceCatalog ??= createPostgresVoiceCatalog(env.DATABASE_URL)
      voiceArchive ??= createPostgresVoiceArchive(env.DATABASE_URL)
    }
    return handleCompanionRequest(request, {
      checkRateLimit,
      clientAddress: request.headers.get('x-vercel-forwarded-for') ?? 'unknown',
      conversationStore,
      defer: waitUntil,
      env: {
        COMPANION_FISH_KEY: env.COMPANION_FISH_KEY,
        COMPANION_FISH_REFERENCE: env.COMPANION_FISH_REFERENCE,
        COMPANION_MODEL_PROVIDER: env.COMPANION_MODEL_PROVIDER,
        COMPANION_OPENAI_KEY: env.COMPANION_OPENAI_KEY,
        COMPANION_OPENAI_MODEL: env.COMPANION_OPENAI_MODEL,
        COMPANION_OPENROUTER_KEY: env.COMPANION_OPENROUTER_KEY,
        COMPANION_OPENROUTER_MODEL: env.COMPANION_OPENROUTER_MODEL,
        COMPANION_OTP_EXTERNAL_WORKER: env.COMPANION_OTP_EXTERNAL_WORKER,
        CRON_SECRET: env.CRON_SECRET,
        NEON_AUTH_BASE_URL: env.NEON_AUTH_BASE_URL,
        VERCEL_ENV: env.VERCEL_ENV,
      },
      memoryStore,
      modelStore,
      otpAdmission,
      otpDispatch,
      quotaStore,
      rateLimit: limitRequest,
      sessionAdmission,
      voiceArchive,
      voiceCatalog,
      voiceQueue,
    })
  },
}
