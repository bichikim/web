import {
  type CompanionModel,
  modelId,
  modelProvider,
  type ModelProvider,
} from '../../companion/model-settings.js'
import type {CompanionEnvironment} from './types.js'
import {canMeterReply} from './reply-cost.js'

export const DEFAULT_OPENAI_MODEL = 'gpt-6-luna'

export const readProviderKey = (env: CompanionEnvironment, provider: ModelProvider) =>
  (provider === 'openai' ? env.COMPANION_OPENAI_KEY : env.COMPANION_OPENROUTER_KEY)?.trim()

export const readProviderModel = (env: CompanionEnvironment, provider: ModelProvider) => {
  const configured =
    provider === 'openai'
      ? env.COMPANION_OPENAI_MODEL?.trim() || DEFAULT_OPENAI_MODEL
      : env.COMPANION_OPENROUTER_MODEL?.trim()
  return modelId.safeParse(configured).data ?? null
}

export const readEnvironmentPriority = (
  env: CompanionEnvironment,
): ReadonlyArray<CompanionModel> => {
  const provider = modelProvider.safeParse(env.COMPANION_MODEL_PROVIDER?.trim() || 'openai').data
  if (provider === undefined) {
    return []
  }
  const model = readProviderModel(env, provider)
  return model === null ? [] : [{model, provider}]
}

export const activeModelPriority = (
  env: CompanionEnvironment,
  saved: readonly CompanionModel[] | null,
  metered: boolean,
) => {
  const fallback = readEnvironmentPriority(env)
  if (!metered) {
    return {priority: saved ?? fallback, source: saved === null ? 'environment' : 'saved'}
  }
  const usable = (model: CompanionModel) =>
    Boolean(readProviderKey(env, model.provider)) && canMeterReply(model)
  const priority = saved?.filter(usable) ?? []
  if (priority.length > 0) {
    return {priority, source: 'saved'}
  }
  const defaultModel: CompanionModel = {model: DEFAULT_OPENAI_MODEL, provider: 'openai'}
  return {priority: [...fallback, defaultModel].filter(usable).slice(0, 1), source: 'environment'}
}
