import {facilityEfficiency} from './facility-efficiency'
import {MODULES} from './catalog'
import {facilityCapacity} from './facility-potential'
import {SETTINGS} from './settings/current'
import {type GameState, type Planet, PRODUCTION_MODULES, type ProductionModule} from './types'

export const isProductionModule = (module: string): module is ProductionModule =>
  PRODUCTION_MODULES.some((id) => id === module)

export const shipJobFacility = (module: string): ProductionModule =>
  module === 'scout' || module === 'miner' || module === 'mothership'
    ? 'shipyard'
    : 'construction-yard'

export const productionLevel = (
  state: Pick<GameState, 'productionLevels'>,
  module: ProductionModule,
  slot: number,
): number => state.productionLevels?.[module]?.[slot] ?? 1

export const productionModuleName = (
  state: Pick<GameState, 'productionLevels'>,
  module: ProductionModule,
  slot: number,
): string => `${MODULES[module].name} ${slot + 1} · Lv${productionLevel(state, module, slot)}`

export const productionSlots = (state: GameState, module: ProductionModule) =>
  Array.from({length: module === 'shipyard' ? state.modules[module] : 0}, (_, index) => index)

export const groundSlotRate = (planet: Planet, slot: string): number => {
  const facility = planet.buildings.find(({id}) => id === slot)
  if (facility === undefined || !facility.enabled || !isProductionModule(facility.kind)) {
    return 0
  }
  return (
    SETTINGS.balance.groundConstructionRate *
    facilityCapacity(facility.kind, facility.level) *
    facilityEfficiency(facility)
  )
}

export const groundSlot = (planet: Planet, kind: ProductionModule, occupied: readonly string[]) =>
  planet.buildings.find(
    ({id, kind: idKind}) =>
      idKind === kind && !occupied.includes(id) && groundSlotRate(planet, id) > 0,
  )
