import {MODULES} from './catalog'
import {developmentDemand} from './development-demand'
import type {ModuleId} from './types'
import {SETTINGS} from './settings/current'
/** Passive capacity has no operating charge; the first two active units retain basic upkeep. */
export const moduleDemand = (module: ModuleId, count: number) => {
  const {upkeep} = MODULES[module]
  const demand = developmentDemand(Math.max(1, count - SETTINGS.development.basicModuleCount + 1))
  return {
    consumables: count > 0 && upkeep > 0 ? demand.consumables : 0,
    energy: upkeep * count * demand.energy,
  }
}
