import {BALANCE} from './balance'
import {craftUnderConstruction, reservedHangarBerths} from './craft-construction'
import {isProductionModule, shipJobFacility} from './production-slots'
import {orderEnergy} from './order-energy'
import {cargoCapacity, cargoSpace, populationCapacity, spendEnergy} from './state'
import type {Failure, GameDraft, ModuleId} from './types'

const moduleInUse = (state: GameDraft, module: ModuleId): boolean => {
  if (module === 'academy') {
    return state.training !== null
  }
  if (!isProductionModule(module)) {
    return false
  }
  const last = state.modules[module] - 1
  return (
    (module === 'shipyard' && last === 0 && craftUnderConstruction(state)) ||
    (state.constructionJobs?.some(
      (job) =>
        (shipJobFacility(job.module) === module && job.slot === last) ||
        (job.module === module && job.upgrade === last),
    ) ??
      false)
  )
}

/** Removes one installed module, preserving housing, cargo and craft capacity. Materials are not refunded. */
export const dismantleModule = (state: GameDraft, module: ModuleId): Failure | null => {
  if (state.location.kind !== 'orbit' || state.modules[module] <= 0) {
    return 'unavailable'
  }
  if (module === 'construction-yard') {
    return 'unavailable'
  }
  if (moduleInUse(state, module)) {
    return 'busy'
  }
  const next = {...state, modules: {...state.modules, [module]: state.modules[module] - 1}}
  if (
    state.population + state.children > populationCapacity(next) ||
    cargoSpace(state) > cargoCapacity(next) ||
    reservedHangarBerths(state) > next.modules.hangar * BALANCE.hangarCapacity
  ) {
    return 'capacity'
  }
  if (!spendEnergy(state, orderEnergy(state, {module, type: 'dismantle-module'}).immediate)) {
    return 'no-energy'
  }
  state.modules = next.modules
  if (isProductionModule(module) && state.productionLevels?.[module] !== undefined) {
    state.productionLevels[module] = state.productionLevels[module]?.slice(0, next.modules[module])
  }
  state.shields = Math.min(state.shields, state.modules.shield * BALANCE.shieldCapacity)
  state.garden = Math.min(state.garden, state.modules.hydroponics * BALANCE.gardenCapacity)
  if (state.modules[module] === 0) {
    state.paused = state.paused.filter((id) => id !== module)
    state.disabled = state.disabled.filter((id) => id !== module)
    state.damaged = state.damaged.filter((id) => id !== module)
  }
  if (state.modules.cloning + state.modules.fertility === 0) {
    state.recoveryProgress = 0
  }
  return null
}
