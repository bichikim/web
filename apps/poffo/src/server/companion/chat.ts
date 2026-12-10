import {z} from 'zod'
import {requireAccount} from './auth.js'
import {HTTP, json, readJson} from './http.js'
import {
  type MemoryAccess,
  type MemorySourceMessage,
  recallMemories,
  saveSummarizedMemories,
} from './memory.js'
import {readEnvironmentPriority, readProviderKey} from './model-environment.js'
import {dailyAccountKey, DAY_SECONDS} from './postgres-quota-store.js'
import {replyByPriority} from './reply-by-priority.js'
import type {CompanionMemoryFact, CompanionMemoryReference, CompanionOptions} from './types.js'
import {
  COMPANION_CHAT_MAXIMUM_BYTES,
  COMPANION_CHAT_MAXIMUM_MESSAGE_LENGTH,
} from '../../companion/chat-limits.js'
import {
  MAXIMUM_SUMMARY_LENGTH,
  readConversationSummary,
} from '../../companion/conversation-context.js'
import {memorySource} from '../../companion/memory.js'
import {DEFAULT_DAILY_LIMIT} from '../../companion/usage-settings.js'
import {emotionOptionsSchema} from '../../companion/narrated-reply.js'

const CHAT_RATE_LIMIT = 10
const SUMMARY_MEMORY_READ_BUDGET_MS = 1000
const chatSchema = z
  .object({
    emotions: emotionOptionsSchema.optional(),
    messages: z
      .array(
        z.object({
          content: z.string().trim().min(1).max(COMPANION_CHAT_MAXIMUM_MESSAGE_LENGTH),
          role: z.enum(['user', 'assistant']),
          source: memorySource.optional(),
        }),
      )
      .min(1),
    remember: z.literal(true).optional(),
    summarize: z.literal(true).optional(),
    summary: z.string().trim().min(1).max(MAXIMUM_SUMMARY_LENGTH).optional(),
  })
  .refine(({messages, remember, summarize}) =>
    summarize ? isCompleteHistory(messages) : !remember && messages.at(-1)?.role === 'user',
  )

const isCompleteHistory = (messages: ReadonlyArray<{readonly role: 'assistant' | 'user'}>) =>
  messages.length % 2 === 0 &&
  messages.every(({role}, index) => role === (index % 2 === 0 ? 'user' : 'assistant'))

interface MemoryContext {
  readonly memories: readonly CompanionMemoryFact[]
  readonly references: readonly CompanionMemoryReference[]
}

const memoryForRequest = async (
  access: MemoryAccess | undefined,
  {messages, remember, summarize}: z.infer<typeof chatSchema>,
): Promise<MemoryContext> => {
  if (access === undefined) {
    return {memories: [], references: []}
  }
  if (!summarize) {
    return {memories: await recallMemories(access, messages), references: []}
  }
  if (remember) {
    const limit = AbortSignal.any([
      access.signal,
      AbortSignal.timeout(SUMMARY_MEMORY_READ_BUDGET_MS),
    ])
    const references = await access.store.recent(access.userId, limit).catch(() => [])
    return {memories: references, references}
  }
  return {memories: [], references: []}
}

const summaryResponse = async (
  response: Response,
  access: MemoryAccess,
  messages: readonly MemorySourceMessage[],
  references: readonly CompanionMemoryReference[],
): Promise<Response> => {
  const {text} = z.object({text: z.string()}).parse(await response.json())
  const summary = readConversationSummary(text)
  const memorySaved = await saveSummarizedMemories(access, messages, text, references)
  return json({memorySaved, text: JSON.stringify({summary})})
}

export const reply = async (request: Request, options: CompanionOptions): Promise<Response> => {
  const account = await requireAccount(request, options)
  if (account instanceof Response) {
    return account
  }
  const chat = chatSchema.safeParse(await readJson(request, COMPANION_CHAT_MAXIMUM_BYTES))
  if (!chat.success) {
    return json({error: 'invalid_request'}, HTTP.BAD_REQUEST)
  }
  const {messages, remember, summarize} = chat.data
  const {env, memoryStore, modelStore, quotaStore, rateLimit} = options
  const fallback = readEnvironmentPriority(env)
  if (modelStore === undefined && fallback.length === 0) {
    return json({error: 'unavailable'}, HTTP.SERVICE_UNAVAILABLE)
  }
  const summaryKey = `chat:summary:account:${account.id}`
  const allowed = summarize
    ? (await rateLimit(summaryKey, CHAT_RATE_LIMIT)) &&
      (await rateLimit(`${summaryKey}:day`, DEFAULT_DAILY_LIMIT, DAY_SECONDS))
    : (await rateLimit(`chat:account:${account.id}`, CHAT_RATE_LIMIT)) &&
      (quotaStore === undefined
        ? await rateLimit(dailyAccountKey(account.id), DEFAULT_DAILY_LIMIT, DAY_SECONDS)
        : await quotaStore.reserve(account.id, request.signal))
  if (!allowed) {
    return json({error: 'limit'}, HTTP.TOO_MANY_REQUESTS)
  }
  const access =
    memoryStore === undefined
      ? undefined
      : {
          key: readProviderKey(env, 'openai'),
          signal: request.signal,
          store: memoryStore,
          userId: account.id,
        }
  const [configuration, {memories, references}] = await Promise.all([
    modelStore?.read(request.signal),
    memoryForRequest(access, chat.data),
  ])
  const extract = access === undefined ? undefined : remember
  const response = await replyByPriority(
    configuration?.priority ?? fallback,
    {...chat.data, compaction: configuration?.compaction ?? undefined, memories, remember: extract},
    options,
    request.signal,
  )
  return response.ok && extract && access !== undefined
    ? summaryResponse(response, access, messages, references)
    : response
}
