// oxlint-disable eslint-js/camelcase -- Provider APIs define these JSON field names.
import {z} from 'zod'
import {
  type CloudContextUsage,
  conversationSummaryFormat,
  readConversationSummary,
} from '../../companion/conversation-context.js'
import type {CompanionModel} from '../../companion/model-settings.js'
import {conversationMemoryFormat, readMemorySummary} from '../../companion/memory.js'
import {
  type EmotionOption,
  fitNarratedReply,
  type NarratedReply,
  narrationFormat,
  readNarratedReply,
} from '../../companion/narrated-reply.js'
import type {ReplyUpdate} from '../../companion/reply-stream.js'
import {HTTP, readJson} from './http.js'
import {createNarrationStream} from './narration-stream.js'
import {readModelContextWindow} from './model-context.js'
import {DEFAULT_OPENAI_MODEL, readProviderKey} from './model-environment.js'
import {readProviderStream} from './provider-stream.js'
import {readReplyCost} from './reply-cost.js'
import type {CompanionEnvironment} from './types.js'

const MAXIMUM_OUTPUT_TOKENS = 384
const NARRATED_OUTPUT_TOKENS = 576
const MEMORY_OUTPUT_TOKENS = 1_600
const MAXIMUM_REPLY_BYTES = 65_536
const REFUSAL_TEXT = '이 요청에는 답변할 수 없어요.'

export interface Message {
  readonly content: string
  readonly role: 'user' | 'assistant' | 'system'
}

export type ReplyFailure =
  | {readonly reason: 'provider-http-error'; readonly upstreamStatus: number}
  | {
      readonly reason:
        | 'cancelled'
        | 'empty-response'
        | 'incomplete-response'
        | 'invalid-response'
        | 'missing-provider-key'
        | 'output-token-limit'
        | 'provider-response-error'
        | 'timeout'
        | 'transport-error'
    }

type FailedReply = {readonly ok: false} & ReplyFailure
interface ProviderReply {
  readonly ok: true
  readonly text: string
  readonly truncated?: true
  readonly inputTokens?: number | undefined
  readonly model?: string | undefined
}
type ProviderResult = ProviderReply | FailedReply
type ReplyResult =
  | {
      readonly ok: true
      readonly reply: NarratedReply & {readonly contextUsage?: CloudContextUsage}
    }
  | FailedReply

const replyText = (
  text: string | null | undefined,
  inputTokens: number | undefined,
  model: string | undefined,
): ProviderResult =>
  text ? {inputTokens, model, ok: true, text} : {ok: false, reason: 'empty-response'}

const reportedModel = z.string().optional().catch(undefined)
const inputTokens = z.int().nonnegative().optional()

const interruption = (cause: unknown): FailedReply =>
  cause instanceof Error && cause.name === 'TimeoutError'
    ? {ok: false, reason: 'timeout'}
    : {ok: false, reason: 'cancelled'}

const openAiAnswer = z
  .object({
    incomplete_details: z.object({reason: z.string()}).nullish(),
    model: reportedModel,
    output: z.array(
      z.object({
        content: z
          .array(
            z.object({
              refusal: z.string().optional(),
              text: z.string().optional(),
              type: z.string(),
            }),
          )
          .optional(),
        type: z.string(),
      }),
    ),
    status: z.enum(['completed', 'incomplete']),
    usage: z.object({input_tokens: inputTokens}).nullish().catch(undefined),
  })
  .transform(({incomplete_details, model, output, status, usage}): ProviderResult => {
    const reply = (text: string | null | undefined) => replyText(text, usage?.input_tokens, model)
    const content = output
      .filter((item) => item.type === 'message')
      .flatMap((item) => item.content ?? [])
    const refusal = content.find((item) => item.type === 'refusal')
    if (refusal !== undefined || incomplete_details?.reason === 'content_filter') {
      return reply(refusal?.refusal?.trim() || REFUSAL_TEXT)
    }
    const text = content
      .filter((item) => item.type === 'output_text')
      .map((item) => item.text ?? '')
      .join('\n')
      .trim()
    if (status === 'completed') {
      return reply(text)
    }
    if (incomplete_details?.reason === 'max_output_tokens') {
      return text
        ? {inputTokens: usage?.input_tokens, model, ok: true, text, truncated: true}
        : {ok: false, reason: 'output-token-limit'}
    }
    return {ok: false, reason: 'incomplete-response'}
  })

const openRouterAnswer = z
  .object({
    choices: z.array(
      z.object({
        finish_reason: z.string().nullish(),
        message: z.object({
          content: z.string().trim().nullish(),
          refusal: z.string().trim().nullish(),
        }),
      }),
    ),
    model: reportedModel,
    usage: z.object({prompt_tokens: inputTokens}).nullish().catch(undefined),
  })
  .transform(({choices, model, usage}): ProviderResult => {
    const [choice] = choices
    const refusal = choice?.message.refusal
    if (choice?.finish_reason === 'content_filter' || refusal) {
      return replyText(refusal || REFUSAL_TEXT, usage?.prompt_tokens, model)
    }
    return choice?.finish_reason === 'error'
      ? {ok: false, reason: 'provider-response-error'}
      : replyText(choice?.message.content, usage?.prompt_tokens, model)
  })

const routerModeration = z.object({
  error: z.object({
    metadata: z.object({
      error_type: z.string().optional(),
      reasons: z.array(z.string()).optional(),
    }),
  }),
})

const selectProvider = (
  {provider, model}: CompanionModel,
  messages: ReadonlyArray<Message>,
  {
    emotions,
    onCost,
    remember,
    summarize,
  }: Pick<GenerateReplyOptions, 'emotions' | 'onCost' | 'remember' | 'summarize'>,
) => {
  const maximumTokens = remember
    ? MEMORY_OUTPUT_TOKENS
    : emotions.length > 0
      ? NARRATED_OUTPUT_TOKENS
      : MAXIMUM_OUTPUT_TOKENS
  switch (provider) {
    case 'openai': {
      const format = summarize
        ? remember
          ? conversationMemoryFormat
          : conversationSummaryFormat
        : emotions.length > 0
          ? narrationFormat(emotions)
          : undefined
      return {
        answer: openAiAnswer,
        body: {
          input: messages,
          max_output_tokens: maximumTokens,
          model,
          ...(model === DEFAULT_OPENAI_MODEL ? {reasoning: {effort: 'none'}} : {}),
          store: false,
          ...(model === DEFAULT_OPENAI_MODEL && format !== undefined ? {text: {format}} : {}),
        },
        url: 'https://api.openai.com/v1/responses',
      }
    }
    case 'openrouter':
      return {
        answer: openRouterAnswer,
        body: {
          max_completion_tokens: maximumTokens,
          messages,
          model,
          provider: {data_collection: 'deny'},
          ...(onCost === undefined ? {} : {usage: {include: true}}),
        },
        url: 'https://openrouter.ai/api/v1/chat/completions',
      }
  }
}

interface GenerateReplyOptions {
  readonly signal: AbortSignal
  readonly emotions: readonly EmotionOption[]
  readonly fetch: typeof fetch
  readonly onCost?: ((spent: number) => void) | undefined
  readonly onDispatch?: (() => void) | undefined
  readonly onUpdate?: ((update: ReplyUpdate) => void) | undefined
  readonly remember?: true | undefined
  readonly summarize?: true | undefined
}

const normalizeReply = (
  providerResult: ProviderResult,
  emotions: readonly EmotionOption[],
  summarize?: true,
  remember?: true,
): ReplyResult => {
  if (!providerResult.ok) {
    return providerResult
  }
  if (
    summarize &&
    (remember
      ? readMemorySummary(providerResult.text)
      : readConversationSummary(providerResult.text)) === undefined
  ) {
    return {ok: false, reason: 'invalid-response'}
  }
  const reply = readNarratedReply(providerResult.text, emotions)
  if (reply === undefined) {
    return {ok: false, reason: 'invalid-response'}
  }
  return {
    ok: true,
    reply: summarize ? reply : fitNarratedReply(reply, providerResult.truncated === true),
  }
}

const resolveReply = async (
  providerResult: ProviderResult,
  selection: CompanionModel,
  key: string,
  {emotions, fetch: requestFetch, remember, summarize}: Omit<GenerateReplyOptions, 'signal'>,
): Promise<ReplyResult> => {
  const answer = normalizeReply(providerResult, emotions, summarize, remember)
  if (!answer.ok || summarize || !providerResult.ok || providerResult.inputTokens === undefined) {
    return answer
  }
  const contextWindow = await readModelContextWindow(
    selection,
    providerResult.model,
    key,
    requestFetch,
  )
  return contextWindow === undefined
    ? answer
    : {
        ok: true,
        reply: {
          ...answer.reply,
          contextUsage: {contextWindow, inputTokens: providerResult.inputTokens},
        },
      }
}

const readReplyPayload = (
  response: Response,
  selection: CompanionModel,
  {emotions, onUpdate, signal}: Pick<GenerateReplyOptions, 'emotions' | 'onUpdate' | 'signal'>,
): Promise<unknown> =>
  onUpdate === undefined || !response.headers.get('Content-Type')?.includes('text/event-stream')
    ? readJson(response, MAXIMUM_REPLY_BYTES)
    : readProviderStream(
        response,
        selection.provider,
        signal,
        createNarrationStream(emotions, onUpdate),
      ).catch(() => undefined)

const recordReplyCost = (
  selection: CompanionModel,
  payload: unknown,
  onCost: GenerateReplyOptions['onCost'],
) => {
  if (onCost === undefined) {
    return
  }
  const spent = readReplyCost(selection, payload)
  if (spent === undefined) {
    console.warn('companion_reply_usage_missing', selection)
  } else {
    onCost(spent)
  }
}

const dispatchReply = (
  provider: ReturnType<typeof selectProvider>,
  key: string,
  {
    fetch: requestFetch,
    onDispatch,
    onUpdate,
    signal,
  }: Pick<GenerateReplyOptions, 'fetch' | 'onDispatch' | 'onUpdate' | 'signal'>,
) => {
  const body = JSON.stringify(
    onUpdate === undefined ? provider.body : {...provider.body, stream: true},
  )
  onDispatch?.()
  return requestFetch(provider.url, {
    body,
    headers: {Authorization: `Bearer ${key}`, 'Content-Type': 'application/json'},
    method: 'POST',
    redirect: 'manual',
    signal,
  }).catch(
    (cause: unknown): FailedReply =>
      signal.aborted || (cause instanceof Error && cause.name === 'TimeoutError')
        ? interruption(signal.aborted ? signal.reason : cause)
        : {ok: false, reason: 'transport-error'},
  )
}

export const generateReply = async (
  env: CompanionEnvironment,
  selection: CompanionModel,
  messages: ReadonlyArray<Message>,
  options: GenerateReplyOptions,
): Promise<ReplyResult> => {
  const {
    emotions: requestedEmotions,
    fetch: requestFetch,
    onCost,
    onUpdate,
    remember,
    signal,
    summarize,
  } = options
  const key = readProviderKey(env, selection.provider)
  if (signal.aborted) {
    return interruption(signal.reason)
  }
  if (!key) {
    return {ok: false, reason: 'missing-provider-key'}
  }
  const emotions = summarize ? [] : requestedEmotions
  const provider = selectProvider(selection, messages, {emotions, onCost, remember, summarize})
  const response = await dispatchReply(provider, key, options)
  if (signal.aborted) {
    return interruption(signal.reason)
  }
  if (!(response instanceof Response)) {
    return response
  }
  if (!response.ok) {
    if (selection.provider === 'openrouter' && response.status === HTTP.FORBIDDEN) {
      const moderation = routerModeration.safeParse(await readJson(response, MAXIMUM_REPLY_BYTES))
      const metadata = moderation.data?.error.metadata
      if (signal.aborted) {
        return interruption(signal.reason)
      }
      if (metadata?.error_type === 'content_policy_violation' || metadata?.reasons?.length) {
        return {ok: true, reply: {text: REFUSAL_TEXT}}
      }
    } else {
      await response.body?.cancel().catch(() => undefined)
    }
    return {ok: false, reason: 'provider-http-error', upstreamStatus: response.status}
  }
  const payload = await readReplyPayload(response, selection, {emotions, onUpdate, signal})
  recordReplyCost(selection, payload, onCost)
  const result = provider.answer.safeParse(payload)
  if (signal.aborted) {
    return interruption(signal.reason)
  }
  return result.success
    ? resolveReply(result.data, selection, key, {
        emotions,
        fetch: requestFetch,
        remember,
        summarize,
      })
    : {ok: false, reason: 'invalid-response'}
}
