import {z} from 'zod'
import {requireAccount} from './auth.js'
import {HTTP, json, readJson} from './http.js'
import {generateReply, readCompanionModelProvider} from './generate-reply.js'
import type {CompanionOptions} from './types.js'
import {
  COMPANION_CHAT_MAXIMUM_BYTES,
  COMPANION_CHAT_MAXIMUM_MESSAGE_LENGTH,
  COMPANION_CHAT_MAXIMUM_MESSAGES,
} from '../../companion/chat-limits.js'

const CHAT_RATE_LIMIT = 10
const DAILY_ACCOUNT_LIMIT = 100
const DAILY_PROVIDER_LIMIT = 1000
const DAY_SECONDS = 86_400
const chatSchema = z.object({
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
  const account = await requireAccount(request, options.env)
  if (account instanceof Response) {
    return account
  }
  const chat = chatSchema.safeParse(await readJson(request, COMPANION_CHAT_MAXIMUM_BYTES))
  if (!chat.success || chat.data.messages.at(-1)?.role !== 'user') {
    return json({error: 'invalid_request'}, HTTP.BAD_REQUEST)
  }
  const provider = readCompanionModelProvider(options.env)
  if (provider === undefined) {
    return json({error: 'unavailable'}, HTTP.SERVICE_UNAVAILABLE)
  }
  const {rateLimit} = options
  const allowed =
    (await rateLimit(`chat:account:${account}`, CHAT_RATE_LIMIT)) &&
    (await rateLimit(`chat:account:day:${account}`, DAILY_ACCOUNT_LIMIT, DAY_SECONDS)) &&
    (await rateLimit(`chat:provider:day:${provider}`, DAILY_PROVIDER_LIMIT, DAY_SECONDS))
  if (!allowed) {
    return json({error: 'limit'}, HTTP.TOO_MANY_REQUESTS)
  }
  const text = await generateReply(options.env, chat.data.messages, request.signal)
  return text === undefined ? json({error: 'unavailable'}, HTTP.SERVICE_UNAVAILABLE) : json({text})
}
