import {z} from 'zod'

export const TRAIT_IDS = ['care', 'conservation', 'curiosity', 'risk'] as const
export const MAXIMUM_TRAIT_CHANGES = 2
export const MAXIMUM_TRAIT_DELTA = 1
const MAXIMUM_REASON = 240
export const traitChangeSchema = z.strictObject({
  delta: z
    .number()
    .min(-MAXIMUM_TRAIT_DELTA)
    .max(MAXIMUM_TRAIT_DELTA)
    .refine((delta) => delta !== 0),
  reason: z.string().trim().min(1).max(MAXIMUM_REASON),
  trait: z.enum(TRAIT_IDS),
})
export const choiceTraitsSchema = z
  .array(traitChangeSchema)
  .max(MAXIMUM_TRAIT_CHANGES)
  .refine((changes) => new Set(changes.map((change) => change.trait)).size === changes.length)
export type TraitChange = z.infer<typeof traitChangeSchema>
