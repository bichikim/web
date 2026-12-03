import {FACILITY_IDS} from './types'
import {z} from 'zod'

export const savedFacilityKind = z.enum([
  ...FACILITY_IDS,
  'extractor',
  'refinery',
  'recycler',
  'regenerator',
])
