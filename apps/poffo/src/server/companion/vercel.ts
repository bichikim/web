import {handleCompanionRequest} from './handle-companion-request.js'
import {createPostgresRateLimit} from './postgres-rate-limit.js'
import type {CompanionRateLimit} from './types.js'

let rateLimit: CompanionRateLimit | undefined

const limitRequest: CompanionRateLimit = (key, limit, windowSeconds) => {
  rateLimit ??= createPostgresRateLimit(process.env.DATABASE_URL)
  return rateLimit(key, limit, windowSeconds)
}

export default {
  fetch(request: Request): Promise<Response> {
    const {env} = process
    return handleCompanionRequest(request, {
      clientAddress: request.headers.get('x-vercel-forwarded-for') ?? 'unknown',
      env: {
        COMPANION_MODEL_PROVIDER: env.COMPANION_MODEL_PROVIDER,
        COMPANION_OPENAI_KEY: env.COMPANION_OPENAI_KEY,
        COMPANION_OPENAI_MODEL: env.COMPANION_OPENAI_MODEL,
        COMPANION_OPENROUTER_KEY: env.COMPANION_OPENROUTER_KEY,
        COMPANION_OPENROUTER_MODEL: env.COMPANION_OPENROUTER_MODEL,
        NEON_AUTH_BASE_URL: env.NEON_AUTH_BASE_URL,
      },
      rateLimit: limitRequest,
    })
  },
}
