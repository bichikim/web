import {z} from 'zod'
import {STATE_VERSION} from './types'
const LEGACY_STATE_VERSION = 3
const PRE_PRODUCTION_STATE_VERSION = 4
export const PRODUCTION_STATE_VERSION = 5
export const COLONY_DEVELOPMENT_STATE_VERSION = 6
const MANUAL_STAFFING_STATE_VERSION = 7
export const savedStateVersion = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(LEGACY_STATE_VERSION),
  z.literal(PRE_PRODUCTION_STATE_VERSION),
  z.literal(PRODUCTION_STATE_VERSION),
  z.literal(COLONY_DEVELOPMENT_STATE_VERSION),
  z.literal(MANUAL_STAFFING_STATE_VERSION),
  z.literal(STATE_VERSION),
])
