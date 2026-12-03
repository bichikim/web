import {z} from 'zod'
import type {GroundConstruction} from './types'
import {savedFacilityKind} from './save-facility-kind'

export const savedGroundWork = (maxIdentifier: number) => {
  const count = z.number().finite().nonnegative()
  const groundWork = z.object({
    id: z.string().min(1).max(maxIdentifier),
    progress: count,
    required: count.positive(),
    slot: z.string().min(1),
  })
  return z
    .array(
      z.discriminatedUnion('kind', [
        groundWork.extend({
          building: z.string().min(1).optional(),
          facility: savedFacilityKind,
          kind: z.literal('facility'),
        }),
        groundWork.extend({
          kind: z.literal('craft'),
          role: z.enum(['scout', 'miner']),
          ship: z.string().min(1),
        }),
        groundWork.extend({kind: z.literal('station')}),
      ]),
    )
    .transform((jobs) =>
      jobs.flatMap((job): GroundConstruction[] => {
        if (job.kind !== 'facility') {
          return [job]
        }
        switch (job.facility) {
          case 'construction-yard':
          case 'recycler':
          case 'regenerator':
            return []
          case 'extractor':
            return [{...job, facility: 'farm'}]
          case 'refinery':
            return [{...job, facility: 'generator'}]
          default:
            return [{...job, facility: job.facility}]
        }
      }),
    )
    .optional()
}
