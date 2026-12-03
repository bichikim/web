import {type ModelCatalog, modelCatalogSchema, STORY_MODELS_PATH} from './model-contract'
export const requestModels = async (signal: AbortSignal): Promise<ModelCatalog | null> => {
  try {
    const response = await fetch(STORY_MODELS_PATH, {signal})
    const parsed = modelCatalogSchema.safeParse(await response.json())
    return response.ok && parsed.success ? parsed.data : null
  } catch {
    return null
  }
}
