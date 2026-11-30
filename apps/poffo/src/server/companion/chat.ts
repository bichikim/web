import {z} from 'zod'
import {requireAccount} from './auth.js'
import {HTTP, json, readJson} from './http.js'
import {generateReply} from './generate-reply.js'
import type {CompanionOptions} from './types.js'

const CHAT_RATE_LIMIT = 10
const MAXIMUM_BYTES = 49_152
const MAXIMUM_MESSAGES = 13
const MAXIMUM_MESSAGE_LENGTH = 4000
const chatSchema = z.object({
  messages: z
    .array(
      z.object({
        content: z.string().trim().min(1).max(MAXIMUM_MESSAGE_LENGTH),
        role: z.enum(['user', 'assistant']),
      }),
    )
    .min(1)
    .max(MAXIMUM_MESSAGES),
})
export const reply = async (request: Request, options: CompanionOptions): Promise<Response> => {
  const account = await requireAccount(request, options.env)
  if (account instanceof Response) {
    return account
  }
  const chat = chatSchema.safeParse(await readJson(request, MAXIMUM_BYTES))
  if (!chat.success || chat.data.messages.at(-1)?.role !== 'user') {
    return json({error: 'invalid_request'}, HTTP.BAD_REQUEST)
  }
  if (!(await options.rateLimit(`chat:account:${account}`, CHAT_RATE_LIMIT))) {
    return json({error: 'limit'}, HTTP.TOO_MANY_REQUESTS)
  }
  const text = await generateReply(options.env, chat.data.messages, request.signal)
  return text === undefined ? json({error: 'unavailable'}, HTTP.SERVICE_UNAVAILABLE) : json({text})
}
