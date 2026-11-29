import {z} from 'zod'

const turn = z.number().int().positive()
const count = z.number().finite().nonnegative()
const schedule = z.object({startsAtTurn: turn, triggersAtTurn: turn})

export const savedDisaster = z
  .discriminatedUnion('kind', [
    schedule.extend({
      initialFood: z
        .object({capacity: count, minimum: count})
        .refine(({capacity, minimum}) => minimum <= capacity),
      initialRegeneration: count,
      kind: z.literal('collapse'),
    }),
    schedule.extend({kind: z.literal('flare')}),
  ])
  .refine(({startsAtTurn, triggersAtTurn}) => startsAtTurn <= triggersAtTurn)
