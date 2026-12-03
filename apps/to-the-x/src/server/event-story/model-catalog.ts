import type {ModelCatalog} from '../../experiments/event-composition/model-contract'
import type {StoryConfiguration} from './types'
const PROVIDERS = [
  {id: 'ollama', name: 'Ollama'},
  {id: 'openai', name: 'OpenAI'},
  {id: 'openrouter', name: 'OpenRouter'},
] as const
export const modelCatalog = (configuration: StoryConfiguration): ModelCatalog => ({
  providers: PROVIDERS.flatMap((provider) => {
    const models = configuration.entries
      .filter((entry) => entry.kind === provider.id)
      .map((entry) => entry.model)
    return models.length === 0 ? [] : [{...provider, models}]
  }),
  selection: configuration.selection,
})
