import {z} from 'zod'

const count = z.number().finite().nonnegative()
const MAX_ECCENTRICITY = 0.99
export const savedFormation = z.object({
  coreMass: count.positive().optional(),
  eccentricity: count.max(MAX_ECCENTRICITY),
  environment: z
    .object({atmosphere: count.max(1), stellarCalm: count.max(1), surfaceWater: count.max(1)})
    .optional(),
  heatFlux: count.optional(),
  hostMass: count.positive().optional(),
  initialOrbit: count.positive().optional(),
  kind: z.enum(['rocky', 'icy', 'gas-giant', 'ice-giant']),
  mass: count.positive(),
  orbit: count.positive(),
  period: count.positive(),
  radius: count.positive(),
  stellarTemperature: count.positive().optional(),
  substellarTemperature: count.positive().optional(),
  surface: z.literal('lava').optional(),
  temperature: count.positive(),
})
