import {FACILITIES} from './catalog'
import type {Building} from './types'
export const facilityEfficiency = (building: Building): number =>
  building.enabled ? Math.min(1, building.staff / FACILITIES[building.kind].personnel) : 0
