// oxlint-disable eslint-js/camelcase -- Provider APIs define these JSON field names.
import {z} from 'zod'
import {readJson} from './http.js'
import type {CompanionEnvironment} from './types.js'

const MAXIMUM_OUTPUT_TOKENS = 384
const MAXIMUM_REPLY_BYTES = 65_536
const MODEL_TIMEOUT = 50_000

interface Message {
  readonly content: string
  readonly role: 'user' | 'assistant'
}

const openAiAnswer = z
  .object({
    output: z.array(
      z.object({
        content: z.array(z.object({text: z.string().optional(), type: z.string()})).optional(),
        type: z.string(),
      }),
    ),
    status: z.literal('completed'),
  })
  .transform(({output}) =>
    output
      .filter((item) => item.type === 'message')
      .flatMap((item) => item.content ?? [])
      .filter((item) => item.type === 'output_text')
      .map((item) => item.text ?? '')
      .join('\n')
      .trim(),
  )

const openRouterAnswer = z
  .object({
    choices: z.array(z.object({message: z.object({content: z.string().trim()})})),
  })
  .transform(({choices}) => choices[0]?.message.content)

export const readCompanionModelProvider = (env: CompanionEnvironment) => {
  const provider = env.COMPANION_MODEL_PROVIDER?.trim() || 'openai'
  return provider === 'openai' || provider === 'openrouter' ? provider : undefined
}

const selectProvider = (env: CompanionEnvironment, messages: ReadonlyArray<Message>) => {
  switch (readCompanionModelProvider(env)) {
    case 'openai':
      return {
        answer: openAiAnswer,
        body: {
          input: messages,
          max_output_tokens: MAXIMUM_OUTPUT_TOKENS,
          model: env.COMPANION_OPENAI_MODEL?.trim() || 'gpt-4.1-mini',
          store: false,
        },
        key: env.COMPANION_OPENAI_KEY?.trim(),
        url: 'https://api.openai.com/v1/responses',
      }
    case 'openrouter':
      return {
        answer: openRouterAnswer,
        body: {
          max_completion_tokens: MAXIMUM_OUTPUT_TOKENS,
          messages,
          model: env.COMPANION_OPENROUTER_MODEL?.trim(),
          provider: {data_collection: 'deny'},
        },
        key: env.COMPANION_OPENROUTER_KEY?.trim(),
        url: 'https://openrouter.ai/api/v1/chat/completions',
      }
    default:
      return undefined
  }
}

export const generateReply = async (
  env: CompanionEnvironment,
  messages: ReadonlyArray<Message>,
  signal: AbortSignal,
): Promise<string | undefined> => {
  const provider = selectProvider(env, messages)
  if (!provider?.key || !provider.body.model) {
    return undefined
  }
  const response = await fetch(provider.url, {
    body: JSON.stringify(provider.body),
    headers: {Authorization: `Bearer ${provider.key}`, 'Content-Type': 'application/json'},
    method: 'POST',
    redirect: 'manual',
    signal: AbortSignal.any([signal, AbortSignal.timeout(MODEL_TIMEOUT)]),
  })
  if (!response.ok) {
    await response.body?.cancel()
    return undefined
  }
  const result = provider.answer.safeParse(await readJson(response, MAXIMUM_REPLY_BYTES))
  return result.success ? result.data || undefined : undefined
}
