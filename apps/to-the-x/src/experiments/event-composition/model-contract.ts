import {z} from 'zod'
import {playerContextSchema} from '../../game/events/player-context'
export const STORY_MODELS_PATH = '/api/experiments/event-composition/models'
export const providerIdSchema = z.enum(['ollama', 'openai', 'openrouter'])
const MAXIMUM_IDENTIFIER = 200
export const modelIdSchema = z
  .string()
  .trim()
  .min(1)
  .max(MAXIMUM_IDENTIFIER)
  .regex(/^[\w./:-]+$/u)
export const modelSelectionSchema = z.strictObject({
  model: modelIdSchema,
  provider: providerIdSchema,
})
export type ModelSelection = z.infer<typeof modelSelectionSchema>
export const modelCatalogSchema = z.strictObject({
  providers: z.array(
    z.strictObject({
      id: providerIdSchema,
      models: z.array(modelIdSchema).min(1),
      name: z.string().min(1),
    }),
  ),
  selection: modelSelectionSchema.nullable(),
})
export type ModelCatalog = z.infer<typeof modelCatalogSchema>
export const storyRequestSchema = z.strictObject({
  draft: z.unknown(),
  player: playerContextSchema.optional(),
  selection: modelSelectionSchema,
})
