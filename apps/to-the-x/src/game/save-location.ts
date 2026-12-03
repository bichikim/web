import {z} from 'zod'
import {STATUS_EFFECTS, type StatusEffectId} from './status-effects'
import {WARP_TURNS} from './warp-duration'

const count = z.number().finite().nonnegative()
const integer = count.int()
const system = z.string().min(1)
export const savedStatusEffects = z
  .array(z.enum(Object.keys(STATUS_EFFECTS) as [StatusEffectId, ...StatusEffectId[]]))
  .optional()
export const savedLocation = z.discriminatedUnion('kind', [
  z.object({kind: z.literal('orbit'), planet: z.string(), system}),
  z.object({
    allocation: count,
    distance: count,
    from: z.string(),
    kind: z.literal('cruise'),
    system,
    target: z.string(),
  }),
  z.object({
    from: system,
    kind: z.literal('warp'),
    remaining: integer.transform(() => WARP_TURNS),
    statusEffects: savedStatusEffects,
    surveyed: z.boolean(),
    to: system,
  }),
])
