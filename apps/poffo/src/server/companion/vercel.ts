import {handleCompanionRequest} from './handle-companion-request.js'
import {createPostgresMemoryStore} from './postgres-memory-store.js'
import {createPostgresModelStore} from './postgres-model-store.js'
import {createPostgresQuotaStore} from './postgres-quota-store.js'
import {createPostgresRateLimit} from './postgres-rate-limit.js'
import type {
  CompanionMemoryStore,
  CompanionModelStore,
  CompanionQuotaStore,
  CompanionRateLimit,
  CompanionRateLimitCheck,
} from './types.js'

let rateLimit: CompanionRateLimitCheck | undefined
let modelStore: CompanionModelStore | undefined
let memoryStore: CompanionMemoryStore | undefined
let quotaStore: CompanionQuotaStore | undefined

const checkRateLimit: CompanionRateLimitCheck = (key, limit, windowSeconds) => {
  rateLimit ??= createPostgresRateLimit(process.env.DATABASE_URL)
  return rateLimit(key, limit, windowSeconds)
}
const limitRequest: CompanionRateLimit = async (...args) => (await checkRateLimit(...args)).allowed

export default {
  fetch(request: Request): Promise<Response> {
    const {env} = process
    if (env.DATABASE_URL) {
      memoryStore ??= createPostgresMemoryStore(env.DATABASE_URL)
      modelStore ??= createPostgresModelStore(env.DATABASE_URL)
      quotaStore ??= createPostgresQuotaStore(env.DATABASE_URL)
    }
    return handleCompanionRequest(request, {
      checkRateLimit,
      clientAddress: request.headers.get('x-vercel-forwarded-for') ?? 'unknown',
      env: {
        COMPANION_MODEL_PROVIDER: env.COMPANION_MODEL_PROVIDER,
        COMPANION_OPENAI_KEY: env.COMPANION_OPENAI_KEY,
        COMPANION_OPENAI_MODEL: env.COMPANION_OPENAI_MODEL,
        COMPANION_OPENROUTER_KEY: env.COMPANION_OPENROUTER_KEY,
        COMPANION_OPENROUTER_MODEL: env.COMPANION_OPENROUTER_MODEL,
        CRON_SECRET: env.CRON_SECRET,
        NEON_AUTH_BASE_URL: env.NEON_AUTH_BASE_URL,
      },
      memoryStore,
      modelStore,
      quotaStore,
      rateLimit: limitRequest,
    })
  },
}
