// oxlint-disable eslint-js/camelcase -- Provider JSON uses its documented wire field names.
import {z} from 'zod'
import {outcomeEffectsSchema} from '../../game/events/effect-contract'
import {
  outcomeStoriesSchema,
  situationSchema,
} from '../../experiments/event-composition/story-contract'
import type {ProviderRequest, StoryMessage, StoryPhase, StoryProvider} from './types'
const OUTPUT_TOKENS = {effects: 8192, outcomes: 8192, situation: 4096}
const LUNA_EFFORT = {
  effects: 'low',
  outcomes: 'medium',
  situation: 'low',
} as const
const LOCAL_CONTEXT = {effects: 16384, outcomes: 16384, situation: 8192}
export const providerRequest = (
  provider: StoryProvider,
  messages: readonly StoryMessage[],
  phase: StoryPhase = 'situation',
  format?: Readonly<Record<string, unknown>>,
): ProviderRequest => {
  const schemas = {
    effects: outcomeEffectsSchema,
    outcomes: outcomeStoriesSchema,
    situation: situationSchema,
  }
  const schema = format ?? z.toJSONSchema(schemas[phase])
  const maximumTokens = OUTPUT_TOKENS[phase]
  switch (provider.kind) {
    case 'ollama':
      return {
        body: {
          format: schema,
          messages,
          model: provider.model,
          options: {
            num_ctx: LOCAL_CONTEXT[phase],
            num_predict: maximumTokens,
            temperature: 0.7,
          },
          stream: false,
          think: false,
        },
        headers: {'Content-Type': 'application/json'},
        url: provider.url,
      }
    case 'openai':
    case 'openrouter':
      return {
        body: {
          background: false,
          input: messages,
          max_output_tokens: maximumTokens,
          model: provider.model,
          ...(provider.kind === 'openrouter'
            ? {provider: {sort: 'price'}}
            : {
                reasoning: {
                  effort: provider.model === 'gpt-6-luna' ? LUNA_EFFORT[phase] : 'none',
                },
              }),
          store: false,
          stream: false,
          text: {format: {name: 'event_story', schema, strict: true, type: 'json_schema'}},
        },
        headers: {Authorization: `Bearer ${provider.apiKey}`, 'Content-Type': 'application/json'},
        url:
          provider.kind === 'openai'
            ? 'https://api.openai.com/v1/responses'
            : 'https://openrouter.ai/api/v1/responses',
      }
    default: {
      const unreachable: never = provider
      return unreachable
    }
  }
}
