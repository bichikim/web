import {z} from 'zod'
import {blockedUsageResponse, reserveAccountUsage, trackUsage} from './account-usage.js'
import {requireAccount} from './auth.js'
import {openFishNarration, voiceWorkDeadline} from './live-voice.js'
import {HTTP, json, readJson} from './http.js'
import {indexMemories} from './memory-embeddings.js'
import {type MemoryAccess, recallMemories, summarizedMemoryBatch} from './memory.js'
import {activeModelPriority, readProviderKey} from './model-environment.js'
import {dailyAccountKey, DAY_SECONDS} from './postgres-quota-store.js'
import {replyByPriority} from './reply-by-priority.js'
import {streamReplyResponse} from './reply-response.js'
import type {CompanionMemoryFact, CompanionMemoryReference, CompanionOptions} from './types.js'
import {
  conversationCharacter,
  MAXIMUM_CONTEXT_MESSAGES,
} from '../../companion/conversation-archive.js'
import {
  COMPANION_CHAT_MAXIMUM_ANSWER_LENGTH,
  COMPANION_CHAT_MAXIMUM_BYTES,
  COMPANION_CHAT_MAXIMUM_MESSAGE_LENGTH,
} from '../../companion/chat-limits.js'
import {
  MAXIMUM_SUMMARY_LENGTH,
  readConversationSummary,
} from '../../companion/conversation-context.js'
import {memorySource} from '../../companion/memory.js'
import {emotionOptionsSchema} from '../../companion/narrated-reply.js'
import type {ReplyUpdate} from '../../companion/reply-stream.js'
import {voiceProfileId} from '../../companion/voice-catalog.js'

const CHAT_RATE_LIMIT = 10
const DAILY_REQUEST_LIMIT = 100
const SUMMARY_MEMORY_READ_BUDGET_MS = 1000
const MEMORY_WORK_BUDGET_MS = 25_000
const LAST_USER_IN_SUMMARY = -2
const chatMessage = z
  .object({
    content: z.string().trim().min(1).max(COMPANION_CHAT_MAXIMUM_ANSWER_LENGTH),
    role: z.enum(['user', 'assistant']),
    source: memorySource.optional(),
  })
  .refine(
    ({content, role}) =>
      role === 'assistant' || content.length <= COMPANION_CHAT_MAXIMUM_MESSAGE_LENGTH,
  )

const chatSchema = z
  .object({
    emotions: emotionOptionsSchema.optional(),
    messages: z.array(chatMessage).min(1).max(MAXIMUM_CONTEXT_MESSAGES),
    narrate: z.literal(true).optional(),
    remember: z.literal(true).optional(),
    stream: z.literal(true).optional(),
    summarize: z.literal(true).optional(),
    summary: z.string().trim().min(1).max(MAXIMUM_SUMMARY_LENGTH).optional(),
    timedVoice: z.literal(true).optional(),
    voiceContext: z.object({characterId: conversationCharacter, clipId: z.uuid()}).optional(),
    voiceProfileId: voiceProfileId.nullish(),
  })
  .refine(({messages, remember, summarize}) =>
    summarize ? isCompleteHistory(messages) : !remember && messages.at(-1)?.role === 'user',
  )

const isCompleteHistory = (messages: ReadonlyArray<{readonly role: 'assistant' | 'user'}>) =>
  messages.length % 2 === 0 &&
  messages.every(({role}, index) => role === (index % 2 === 0 ? 'user' : 'assistant'))

interface MemoryContext {
  readonly hasDueWrites: boolean
  readonly memories: readonly CompanionMemoryFact[]
  readonly references: readonly CompanionMemoryReference[]
}

interface SummaryContext {
  readonly chat: z.infer<typeof chatSchema>
  readonly hasDueWrites: boolean
  readonly references: readonly CompanionMemoryReference[]
}

const memoryForRequest = async (
  access: MemoryAccess | undefined,
  {messages, remember, summarize}: z.infer<typeof chatSchema>,
): Promise<MemoryContext> => {
  if (access === undefined) {
    return {hasDueWrites: false, memories: [], references: []}
  }
  if (!summarize) {
    return {...(await recallMemories(access, messages)), references: []}
  }
  if (remember) {
    const limit = AbortSignal.any([
      access.signal,
      AbortSignal.timeout(SUMMARY_MEMORY_READ_BUDGET_MS),
    ])
    const references = await access.store.recent(access.userId, limit).catch(() => [])
    return {hasDueWrites: false, memories: references, references}
  }
  return {hasDueWrites: false, memories: [], references: []}
}

const summaryResponse = async (
  response: Response,
  access: MemoryAccess,
  options: CompanionOptions,
  {chat, references}: SummaryContext,
): Promise<Response> => {
  const {text} = z.object({text: z.string()}).parse(await response.json())
  const {messages, summary: previous} = chat
  const summary = readConversationSummary(text)
  const anchor = messages.at(LAST_USER_IN_SUMMARY)?.source?.id
  if (summary !== undefined && anchor !== undefined && options.conversationStore !== undefined) {
    const batch = summarizedMemoryBatch(messages, text, references)
    const committed = await options.conversationStore.commitSummary(
      access.userId,
      {anchor, batch, previous, text: summary},
      access.signal,
    )
    if (committed === null) {
      return json({error: 'conversation_changed'}, HTTP.CONFLICT)
    }
    if (batch.memories.length > 0 || batch.retirements.length > 0) {
      retryPending(options, access)
    }
  }
  return json({text: JSON.stringify({summary})})
}

const retryPending = (options: CompanionOptions, {key, store, userId}: MemoryAccess) => {
  const signal = AbortSignal.timeout(MEMORY_WORK_BUDGET_MS)
  options.defer?.(
    store
      .applyPending(userId, signal)
      .then((rows) => indexMemories(store, rows, {fetch: options.fetch, key}, signal))
      .catch(() => {
        console.warn('companion_memory_outbox_retry_failed')
      }),
  )
}

const finishReply = (
  response: Response,
  options: CompanionOptions,
  access: MemoryAccess | undefined,
  context: SummaryContext,
) => {
  if (access === undefined) {
    return response
  }
  if (context.hasDueWrites) {
    retryPending(options, access)
  }
  return response.ok && context.chat.remember
    ? summaryResponse(response, access, options, context)
    : response
}

const openChatNarration = (
  {emotions, narrate, timedVoice, voiceContext, voiceProfileId}: z.infer<typeof chatSchema>,
  {
    deadline,
    recordCost,
    signal,
    userId,
  }: {
    readonly deadline: AbortSignal
    readonly recordCost: ReturnType<typeof trackUsage>['record']
    readonly signal: AbortSignal
    readonly userId: string
  },
  options: CompanionOptions,
) => {
  if (!narrate) {
    return undefined
  }
  const archiveKey =
    voiceContext === undefined
      ? undefined
      : options.voiceArchive
          ?.scope(userId, voiceContext.characterId, voiceContext.clipId, signal)
          .catch(() => undefined)
  return openFishNarration(
    {
      archiveKey,
      deadline,
      emotions: emotions ?? [],
      recordCost,
      timedVoice,
      userId,
      voiceProfileId,
    },
    options,
  )
}

const admitChat = async (
  id: string,
  summarize: true | undefined,
  {quotaStore, rateLimit}: CompanionOptions,
  signal: AbortSignal,
) => {
  const key = summarize ? `chat:summary:account:${id}` : `chat:account:${id}`
  if (!(await rateLimit(key, CHAT_RATE_LIMIT))) {
    return json({error: 'limit'}, HTTP.TOO_MANY_REQUESTS)
  }
  if (!summarize && quotaStore !== undefined) {
    const reserve = await reserveAccountUsage(id, quotaStore, signal)
    return typeof reserve === 'string' ? blockedUsageResponse(reserve) : reserve
  }
  if (summarize && quotaStore !== undefined) {
    const {defaultLimit, override, used} = await quotaStore.read(id, signal)
    const limit = override ?? defaultLimit
    if (limit !== 'unlimited' && used >= limit) {
      return blockedUsageResponse('po_exhausted')
    }
  }
  const dailyKey = summarize ? `${key}:day` : dailyAccountKey(id)
  return (await rateLimit(dailyKey, DAILY_REQUEST_LIMIT, DAY_SECONDS))
    ? undefined
    : json({error: 'limit'}, HTTP.TOO_MANY_REQUESTS)
}

export const reply = async (request: Request, options: CompanionOptions): Promise<Response> => {
  const voiceDeadline = voiceWorkDeadline()
  const account = await requireAccount(request, options)
  if (account instanceof Response) {
    return account
  }
  const chat = chatSchema.safeParse(await readJson(request, COMPANION_CHAT_MAXIMUM_BYTES))
  if (!chat.success) {
    return json({error: 'invalid_request'}, HTTP.BAD_REQUEST)
  }
  const {remember, summarize} = chat.data
  const {env, memoryStore, modelStore, quotaStore} = options
  const metered = quotaStore !== undefined
  const fallback = activeModelPriority(env, null, metered).priority
  if (modelStore === undefined && fallback.length === 0) {
    return json({error: 'unavailable'}, HTTP.SERVICE_UNAVAILABLE)
  }
  const settle = await admitChat(account.id, summarize, options, request.signal)
  if (settle instanceof Response) {
    return settle
  }
  const usage = trackUsage(settle, options.defer)
  const access =
    memoryStore === undefined
      ? undefined
      : {
          fetch: options.fetch,
          key: readProviderKey(env, 'openai'),
          signal: request.signal,
          store: memoryStore,
          userId: account.id,
        }
  const [configuration, {hasDueWrites, memories, references}] = await Promise.all([
    modelStore?.read(request.signal),
    memoryForRequest(access, chat.data),
  ]).catch(async (cause: unknown) => {
    await usage.finish()
    throw cause
  })
  const extract = access === undefined ? undefined : remember
  const input = {
    ...chat.data,
    compaction: configuration?.compaction ?? undefined,
    memories,
    onCost: usage.record,
    remember: extract,
  }
  const saved = configuration?.priority ?? null
  const priority = saved === null ? fallback : activeModelPriority(env, saved, metered).priority
  const generate = (signal: AbortSignal, onUpdate?: (update: ReplyUpdate) => void) =>
    replyByPriority(priority, {...input, accountId: account.id, onUpdate}, options, signal)
  if (chat.data.stream && !summarize) {
    return streamReplyResponse(
      request.signal,
      async (signal, onUpdate) =>
        finishReply(await generate(signal, onUpdate), options, access, {
          chat: chat.data,
          hasDueWrites,
          references,
        }),
      openChatNarration(
        chat.data,
        {
          deadline: voiceDeadline,
          recordCost: usage.record,
          signal: request.signal,
          userId: account.id,
        },
        options,
      ),
      usage.finish,
    )
  }
  try {
    const response = await generate(request.signal)
    return finishReply(response, options, access, {chat: chat.data, hasDueWrites, references})
  } finally {
    await usage.finish()
  }
}
