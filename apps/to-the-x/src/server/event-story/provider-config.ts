import {modelIdSchema} from '../../experiments/event-composition/model-contract'
import type {StoryConfiguration, StoryProvider} from './types'
type Environment = Readonly<Record<string, string | undefined>>
const DEFAULT_LOCAL = 'orcarouter/Qwen3.8-27B-Uncensored:mlx-4bit'
const DEFAULT_OPENAI = 'gpt-6-luna,gpt-6.1-sol,gpt-6-astra'
const models = (value: string): readonly string[] => [
  ...new Set(
    value.split(',').flatMap((item) => {
      const parsed = modelIdSchema.safeParse(item)
      return parsed.success ? [parsed.data] : []
    }),
  ),
]
const localEntries = (
  environment: Environment,
  configured: string | undefined,
): readonly StoryProvider[] => {
  try {
    const url = new URL(environment.TO_THE_X_OLLAMA_URL ?? 'http://127.0.0.1:11434')
    const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
    if (
      url.username ||
      url.password ||
      !(url.protocol === 'https:' || (loopback && url.protocol === 'http:'))
    ) {
      return []
    }
    return models(environment.TO_THE_X_OLLAMA_MODELS ?? configured ?? DEFAULT_LOCAL).map(
      (model) => ({kind: 'ollama', model, url: new URL('/api/chat', url).href}),
    )
  } catch {
    return []
  }
}
const cloudEntries = (
  environment: Environment,
  kind: 'openai' | 'openrouter',
  configured: string | undefined,
): readonly StoryProvider[] => {
  const apiKey =
    kind === 'openai'
      ? (environment.TO_THE_X_OPENAI_API_KEY ?? environment.OPENAI_API_KEY)?.trim()
      : environment.TO_THE_X_OPENROUTER_API_KEY?.trim()
  const registered =
    kind === 'openai'
      ? (environment.TO_THE_X_OPENAI_MODELS ?? configured ?? DEFAULT_OPENAI)
      : (environment.TO_THE_X_OPENROUTER_MODELS ?? configured ?? '')
  return apiKey ? models(registered).map((model) => ({apiKey, kind, model})) : []
}
export const providerConfig = (environment: Environment): StoryConfiguration => {
  const preferred = environment.TO_THE_X_LLM_PROVIDER ?? 'ollama'
  const configured = environment.TO_THE_X_LLM_MODEL?.trim()
  const entries = [
    ...localEntries(environment, preferred === 'ollama' ? configured : undefined),
    ...cloudEntries(environment, 'openai', preferred === 'openai' ? configured : undefined),
    ...cloudEntries(environment, 'openrouter', preferred === 'openrouter' ? configured : undefined),
  ]
  const selected = entries.find(
    (entry) => entry.kind === preferred && (configured === undefined || entry.model === configured),
  )
  return {
    entries,
    selection: selected === undefined ? null : {model: selected.model, provider: selected.kind},
  }
}
