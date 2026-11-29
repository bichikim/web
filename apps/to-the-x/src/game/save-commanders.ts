import {z} from 'zod'
import {COMMANDER_ROLES} from './commanders'

export const savedCommanders = z
  .array(
    z.object({
      name: z.string().min(1),
      role: z.enum(COMMANDER_ROLES),
      site: z.string().min(1).nullable(),
    }),
  )
  .refine((roster) => new Set(roster.map(({role}) => role)).size === roster.length)
