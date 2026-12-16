import {z} from 'zod'
import {cloudCompactionPolicy, DEFAULT_CLOUD_COMPACTION} from './compaction-policy.js'
import {DEFAULT_VOICE_SETTINGS, voiceSettings} from './voice-settings.js'

export const MODEL_ID_MAXIMUM_LENGTH = 200
export const MODEL_PRIORITY_MAXIMUM = 4
export const modelProvider = z.enum(['openai', 'openrouter'])
export const modelId = z
  .string()
  .trim()
  .max(MODEL_ID_MAXIMUM_LENGTH)
  .regex(/^[a-z0-9][a-z0-9._:/@+-]*$/iu)
export const companionModel = z.object({model: modelId, provider: modelProvider})
export const modelPriority = z
  .array(companionModel)
  .max(MODEL_PRIORITY_MAXIMUM)
  .refine(
    (models) =>
      new Set(models.map(({model, provider}) => `${provider} ${model}`)).size === models.length,
  )
export const adminModelSettings = z.object({
  compaction: cloudCompactionPolicy.default(DEFAULT_CLOUD_COMPACTION),
  email: z.email(),
  priority: modelPriority,
  providers: z.array(z.object({defaultModel: modelId.nullable(), id: modelProvider})),
  source: z.enum(['environment', 'saved']),
  voice: voiceSettings.default(DEFAULT_VOICE_SETTINGS),
})

export const adminModelUpdate = z.union([
  z.strictObject({compaction: cloudCompactionPolicy.nullable()}),
  z.strictObject({priority: modelPriority.min(1).nullable()}),
  z.strictObject({voice: voiceSettings}),
])

export type CompanionModel = z.infer<typeof companionModel>
export type ModelProvider = z.infer<typeof modelProvider>
export type AdminModelSettings = z.infer<typeof adminModelSettings>
export type AdminModelUpdate = z.infer<typeof adminModelUpdate>
