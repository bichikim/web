import {z} from 'zod'
import {circumtripleBounds} from './generation/circumtriple-bounds'
const MAX_STELLAR_COMPONENTS = 16
const MAX_BINARY_ECCENTRICITY = 0.8
const count = z.number().finite().nonnegative()
const system = z.string().min(1)
const stellarBody = z.object({
  age: count,
  horizon: count.positive().optional(),
  kind: z.enum(['main-sequence', 'black-hole']).optional(),
  lifetime: count.positive(),
  luminosity: count,
  mass: count.positive(),
  spectral: z.enum(['M', 'K', 'G', 'F', 'A', 'B', 'O']),
  temperature: count,
})
export const savedStar = stellarBody
  .extend({
    companions: z
      .array(
        stellarBody.extend({
          eccentricity: count.max(MAX_BINARY_ECCENTRICITY),
          id: z.string().min(1),
          name: z.string().min(1),
          orbit: count.positive(),
        }),
      )
      .max(MAX_STELLAR_COMPONENTS)
      .optional(),
    diskMass: count,
    formationSeed: count.int().optional(),
    metallicity: z.number().finite(),
    planetaryOrbit: z.literal('circumtriple').optional(),
    snowLine: count,
    system,
  })
  .refine((star) => star.planetaryOrbit === undefined || circumtripleBounds(star) !== null)
