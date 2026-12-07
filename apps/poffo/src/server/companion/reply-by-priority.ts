import type {CompanionModel, ModelProvider} from '../../companion/model-settings.js'
import {generateReply, type Message} from './generate-reply.js'
import {HTTP, json} from './http.js'
import {readProviderKey} from './model-environment.js'
import type {CompanionOptions} from './types.js'

const DAILY_PROVIDER_LIMIT = 1000
const DAY_SECONDS = 86_400
const MODEL_REPLY_BUDGET = 50_000

export const replyByPriority = async (
  priority: ReadonlyArray<CompanionModel>,
  messages: ReadonlyArray<Message>,
  options: CompanionOptions,
  requestSignal: AbortSignal,
): Promise<Response> => {
  const {env, rateLimit} = options
  const limited = new Set<ModelProvider>()
  const signal = AbortSignal.any([requestSignal, AbortSignal.timeout(MODEL_REPLY_BUDGET)])
  const attemptBudget = Math.floor(MODEL_REPLY_BUDGET / Math.max(priority.length, 1))
  let attempted = false
  // oxlint-disable no-await-in-loop -- A lower priority model only runs after the previous attempt fails.
  for (const model of priority) {
    if (signal.aborted) {
      break
    }
    if (readProviderKey(env, model.provider) && !limited.has(model.provider)) {
      const allowed = await rateLimit(
        `chat:provider:day:${model.provider}`,
        DAILY_PROVIDER_LIMIT,
        DAY_SECONDS,
      )
      if (allowed && !signal.aborted) {
        attempted = true
        const attempt = AbortSignal.any([signal, AbortSignal.timeout(attemptBudget)])
        const text = await generateReply(env, model, messages, attempt)
        if (text !== undefined && !signal.aborted) {
          return json({text})
        }
      } else if (!allowed) {
        limited.add(model.provider)
      }
    }
  }
  // oxlint-enable no-await-in-loop
  return limited.size > 0 && !attempted && !signal.aborted
    ? json({error: 'limit'}, HTTP.TOO_MANY_REQUESTS)
    : json({error: 'unavailable'}, HTTP.SERVICE_UNAVAILABLE)
}
