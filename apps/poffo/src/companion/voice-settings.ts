import {z} from 'zod'

export const fishVoiceModel = z.enum(['s3-pro-free', 's3-pro'])
export const MAXIMUM_VOICE_CONCURRENCY = 50
export const voiceSettings = z.strictObject({
  concurrency: z.int().min(1).max(MAXIMUM_VOICE_CONCURRENCY),
  model: fishVoiceModel,
})

export type FishVoiceModel = z.infer<typeof fishVoiceModel>
export type VoiceSettings = z.infer<typeof voiceSettings>

export const DEFAULT_VOICE_SETTINGS: VoiceSettings = {concurrency: 5, model: 's3-pro-free'}
