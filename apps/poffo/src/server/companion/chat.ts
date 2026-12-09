import {z} from 'zod'
import {requireAccount} from './auth.js'
import {HTTP, json, readJson} from './http.js'
import {readEnvironmentPriority} from './model-environment.js'
import {dailyAccountKey, DAY_SECONDS} from './postgres-quota-store.js'
import {replyByPriority} from './reply-by-priority.js'
import type {CompanionOptions} from './types.js'
import {
  COMPANION_CHAT_MAXIMUM_BYTES,
  COMPANION_CHAT_MAXIMUM_MESSAGE_LENGTH,
  COMPANION_CHAT_MAXIMUM_MESSAGES,
} from '../../companion/chat-limits.js'
import {DEFAULT_DAILY_LIMIT} from '../../companion/usage-settings.js'
import {emotionOptionsSchema} from '../../companion/narrated-reply.js'

const CHAT_RATE_LIMIT = 10
const chatSchema = z.object({
  emotions: emotionOptionsSchema.optional(),
  messages: z
    .array(
      z.object({
        content: z.string().trim().min(1).max(COMPANION_CHAT_MAXIMUM_MESSAGE_LENGTH),
        role: z.enum(['user', 'assistant']),
      }),
    )
    .min(1)
    .max(COMPANION_CHAT_MAXIMUM_MESSAGES),
})
export const reply = async (request: Request, options: CompanionOptions): Promise<Response> => {
  const account = await requireAccount(request, options)
  if (account instanceof Response) {
    return account
  }
  const chat = chatSchema.safeParse(await readJson(request, COMPANION_CHAT_MAXIMUM_BYTES))
  if (!chat.success || chat.data.messages.at(-1)?.role !== 'user') {
    return json({error: 'invalid_request'}, HTTP.BAD_REQUEST)
  }
  const {env, modelStore, quotaStore, rateLimit} = options
  const fallback = readEnvironmentPriority(env)
  if (modelStore === undefined && fallback.length === 0) {
    return json({error: 'unavailable'}, HTTP.SERVICE_UNAVAILABLE)
  }
  const allowed =
    (await rateLimit(`chat:account:${account.id}`, CHAT_RATE_LIMIT)) &&
    (quotaStore === undefined
      ? await rateLimit(dailyAccountKey(account.id), DEFAULT_DAILY_LIMIT, DAY_SECONDS)
      : await quotaStore.reserve(account.id, request.signal))
  if (!allowed) {
    return json({error: 'limit'}, HTTP.TOO_MANY_REQUESTS)
  }
  const priority = (await modelStore?.read(request.signal)) ?? fallback
  return replyByPriority(priority, chat.data, options, request.signal)
}
