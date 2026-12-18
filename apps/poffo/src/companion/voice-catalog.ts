import {z} from 'zod'

export const MAXIMUM_VOICE_NAME_LENGTH = 60
export const voiceProfileId = z.uuid()
export const voiceName = z.string().trim().min(1).max(MAXIMUM_VOICE_NAME_LENGTH)
export const fishReferenceId = z
  .string()
  .trim()
  .regex(/^[a-z0-9][a-z0-9_-]{0,127}$/iu)

const voiceChoice = z.object({id: voiceProfileId, name: voiceName})
export const voiceProfile = voiceChoice.extend({enabled: z.boolean(), referenceId: fishReferenceId})
export const voiceCatalog = z.object({
  defaultVoiceProfileId: voiceProfileId.nullable(),
  voices: voiceChoice.array(),
})
export const adminVoiceCatalog = voiceCatalog.extend({
  voices: voiceProfile.array(),
})
export const voiceCatalogUpdate = z.discriminatedUnion('action', [
  z.strictObject({action: z.literal('register'), name: voiceName, referenceId: fishReferenceId}),
  z.strictObject({action: z.literal('set-default'), id: voiceProfileId}),
  z.strictObject({action: z.literal('set-enabled'), enabled: z.boolean(), id: voiceProfileId}),
])

export const EMPTY_VOICE_CATALOG = {defaultVoiceProfileId: null, voices: []} as const
export type AdminVoiceCatalog = z.infer<typeof adminVoiceCatalog>
export type VoiceCatalogUpdate = z.infer<typeof voiceCatalogUpdate>
