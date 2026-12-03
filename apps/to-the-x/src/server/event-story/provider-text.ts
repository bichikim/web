// oxlint-disable eslint-js/camelcase -- Provider JSON uses its documented wire field names.
import {z} from 'zod'
import type {ProviderResult, StoryProvider} from './types'
const MAXIMUM_CONTENT = 24000
const localSchema = z.object({
  done: z.literal(true),
  done_reason: z.literal('stop'),
  message: z.object({content: z.string().trim().min(1).max(MAXIMUM_CONTENT)}),
})
const cloudSchema = z.object({
  output: z.array(
    z.object({
      content: z.array(z.object({text: z.string().optional(), type: z.string()})).optional(),
      phase: z.enum(['commentary', 'final_answer']).nullable().optional(),
      type: z.string(),
    }),
  ),
  status: z.literal('completed'),
})
export const providerText = (kind: StoryProvider['kind'], input: unknown): ProviderResult => {
  switch (kind) {
    case 'ollama': {
      const parsed = localSchema.safeParse(input)
      return parsed.success
        ? {ok: true, text: parsed.data.message.content}
        : {code: 'output', ok: false}
    }
    case 'openai':
    case 'openrouter': {
      const parsed = cloudSchema.safeParse(input)
      if (!parsed.success) {
        return {code: 'output', ok: false}
      }
      const final = parsed.data.output.filter(
        (item) => item.type === 'message' && item.phase === 'final_answer',
      )
      const messages =
        final.length > 0 ? final : parsed.data.output.filter((item) => item.phase !== 'commentary')
      const text = messages
        .flatMap((item) =>
          item.type === 'message'
            ? (item.content ?? []).flatMap((content) =>
                content.type === 'output_text' ? [content.text ?? ''] : [],
              )
            : [],
        )
        .join('')
        .trim()
      return text.length > 0 && text.length <= MAXIMUM_CONTENT
        ? {ok: true, text}
        : {code: 'output', ok: false}
    }
    default: {
      const unreachable: never = kind
      return unreachable
    }
  }
}
