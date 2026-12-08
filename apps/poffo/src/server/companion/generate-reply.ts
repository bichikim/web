// oxlint-disable eslint-js/camelcase -- Provider APIs define these JSON field names.
import {z} from 'zod'
import type {CompanionModel} from '../../companion/model-settings.js'
import {HTTP, readJson} from './http.js'
import {DEFAULT_OPENAI_MODEL, readProviderKey} from './model-environment.js'
import type {CompanionEnvironment} from './types.js'

const MAXIMUM_OUTPUT_TOKENS = 384
const MAXIMUM_REPLY_BYTES = 65_536
const REFUSAL_TEXT = '이 요청에는 답변할 수 없어요.'

export interface Message {
  readonly content: string
  readonly role: 'user' | 'assistant'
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

type ReplyResult =
  | {readonly ok: true; readonly text: string}
  | ({readonly ok: false} & ReplyFailure)

const replyText = (text: string | null | undefined): ReplyResult =>
  text ? {ok: true, text} : {ok: false, reason: 'empty-response'}

const interruption = (cause: unknown): ReplyResult =>
  cause instanceof Error && cause.name === 'TimeoutError'
    ? {ok: false, reason: 'timeout'}
    : {ok: false, reason: 'cancelled'}

const openAiAnswer = z
  .object({
    incomplete_details: z.object({reason: z.string()}).nullish(),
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
  })
  .transform(({incomplete_details, output, status}): ReplyResult => {
    const content = output
      .filter((item) => item.type === 'message')
      .flatMap((item) => item.content ?? [])
    const refusal = content.find((item) => item.type === 'refusal')
    if (refusal !== undefined || incomplete_details?.reason === 'content_filter') {
      return replyText(refusal?.refusal?.trim() || REFUSAL_TEXT)
    }
    const text = content
      .filter((item) => item.type === 'output_text')
      .map((item) => item.text ?? '')
      .join('\n')
      .trim()
    if (status === 'completed') {
      return replyText(text)
    }
    if (incomplete_details?.reason === 'max_output_tokens') {
      return text
        ? replyText(text.endsWith('…') ? text : `${text}\n\n…`)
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
  })
  .transform(({choices}): ReplyResult => {
    const [choice] = choices
    const refusal = choice?.message.refusal
    if (choice?.finish_reason === 'content_filter' || refusal) {
      return replyText(refusal || REFUSAL_TEXT)
    }
    return choice?.finish_reason === 'error'
      ? {ok: false, reason: 'provider-response-error'}
      : replyText(choice?.message.content)
  })

const routerModeration = z.object({
  error: z.object({
    metadata: z.object({
      error_type: z.string().optional(),
      reasons: z.array(z.string()).optional(),
    }),
  }),
})

const selectProvider = ({provider, model}: CompanionModel, messages: ReadonlyArray<Message>) => {
  switch (provider) {
    case 'openai': {
      return {
        answer: openAiAnswer,
        body: {
          input: messages,
          max_output_tokens: MAXIMUM_OUTPUT_TOKENS,
          model,
          ...(model === DEFAULT_OPENAI_MODEL ? {reasoning: {effort: 'none'}} : {}),
          store: false,
        },
        url: 'https://api.openai.com/v1/responses',
      }
    }
    case 'openrouter':
      return {
        answer: openRouterAnswer,
        body: {
          max_completion_tokens: MAXIMUM_OUTPUT_TOKENS,
          messages,
          model,
          provider: {data_collection: 'deny'},
        },
        url: 'https://openrouter.ai/api/v1/chat/completions',
      }
  }
}

export const generateReply = async (
  env: CompanionEnvironment,
  selection: CompanionModel,
  messages: ReadonlyArray<Message>,
  signal: AbortSignal,
): Promise<ReplyResult> => {
  const key = readProviderKey(env, selection.provider)
  if (signal.aborted) {
    return interruption(signal.reason)
  }
  if (!key) {
    return {ok: false, reason: 'missing-provider-key'}
  }
  const provider = selectProvider(selection, messages)
  const response = await fetch(provider.url, {
    body: JSON.stringify(provider.body),
    headers: {Authorization: `Bearer ${key}`, 'Content-Type': 'application/json'},
    method: 'POST',
    redirect: 'manual',
    signal,
  }).catch(
    (cause: unknown): ReplyResult =>
      signal.aborted || (cause instanceof Error && cause.name === 'TimeoutError')
        ? interruption(signal.aborted ? signal.reason : cause)
        : {ok: false, reason: 'transport-error'},
  )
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
        return replyText(REFUSAL_TEXT)
      }
    } else {
      await response.body?.cancel().catch(() => undefined)
    }
    return {ok: false, reason: 'provider-http-error', upstreamStatus: response.status}
  }
  const result = provider.answer.safeParse(await readJson(response, MAXIMUM_REPLY_BYTES))
  if (signal.aborted) {
    return interruption(signal.reason)
  }
  return result.success ? result.data : {ok: false, reason: 'invalid-response'}
}
