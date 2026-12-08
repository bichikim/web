import type {CompanionModel, ModelProvider} from '../../companion/model-settings.js'
import {generateReply, type Message, type ReplyFailure} from './generate-reply.js'
import {HTTP, json} from './http.js'
import {readProviderKey} from './model-environment.js'
import type {CompanionOptions} from './types.js'

const DAILY_PROVIDER_LIMIT = 1000
const DAY_SECONDS = 86_400
const MODEL_REPLY_BUDGET = 50_000
type FailedAttempt = CompanionModel & ReplyFailure & {readonly elapsedMs: number}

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
  const attempts: FailedAttempt[] = []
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
        const attempt = AbortSignal.any([signal, AbortSignal.timeout(attemptBudget)])
        const started = Date.now()
        const result = await generateReply(env, model, messages, attempt)
        if (result.ok && !signal.aborted) {
          return json({text: result.text})
        }
        if (!result.ok) {
          const {ok: _ok, ...failure} = result
          attempts.push({...model, ...failure, elapsedMs: Date.now() - started})
        }
      } else if (!allowed) {
        limited.add(model.provider)
      }
    }
  }
  // oxlint-enable no-await-in-loop
  if (limited.size > 0 && attempts.length === 0 && !signal.aborted) {
    return json({error: 'limit'}, HTTP.TOO_MANY_REQUESTS)
  }
  const reason = requestSignal.aborted
    ? 'request-cancelled'
    : signal.aborted
      ? 'request-timeout'
      : attempts.length > 0
        ? 'model-attempts-failed'
        : 'no-model-attempted'
  console.warn('companion_chat_unavailable', {attempts, reason})
  return json({error: 'unavailable'}, HTTP.SERVICE_UNAVAILABLE)
}
