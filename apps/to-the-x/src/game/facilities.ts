import {COMMAND_ENERGY} from './order-energy'
import {BALANCE} from './balance'
import {developmentDemand} from './development-demand'
import {FACILITIES} from './catalog'
import {surfaceBuildings} from './orbital-station'
import {facilityEfficiency} from './facility-efficiency'
import {naturalFoodChange} from './natural-food-change'
import {colonyProduction} from './colony-production'
import {facilityCapacity, facilityConversion, facilityPotential} from './facility-potential'
export {facilityPotential} from './facility-potential'
import {FACILITY_IDS, type Building, type FacilityId, type Planet} from './types'
import {SETTINGS} from './settings/current'
export const FACILITY_RULES = {
  demolishEnergy: COMMAND_ENERGY.demolish,
  maxLevel: SETTINGS.development.maxFacilityLevel,
  maxRecovery: SETTINGS.development.maxRecovery,
}
export const createBuildings = (
  planet: string,
  counts: Partial<Readonly<Record<FacilityId, number>>>,
): Building[] =>
  FACILITY_IDS.filter((kind) => kind !== 'construction-yard').flatMap((kind) =>
    Array.from({length: counts[kind] ?? 0}, (_, index) => ({
      enabled: true,
      id: `${planet}:${kind}:${index + 1}`,
      kind,
      level: 1,
      staff: FACILITIES[kind].personnel,
    })),
  )
export const buildingSpace = (planet: Pick<Planet, 'buildings'>) =>
  surfaceBuildings(planet.buildings).reduce(
    (sum, building) => sum + FACILITIES[building.kind].space,
    0,
  )
export const facilityDisplayName = (building: Pick<Building, 'id' | 'kind'>): string =>
  [FACILITIES[building.kind].name, building.id.split(':').at(-1)].join(' ')
export const initialSettlementSpace = buildingSpace({
  buildings: createBuildings('', SETTINGS.initial.settlement.facilities),
})
export const lifeDemand = (population: number) =>
  Math.ceil(population / BALANCE.lifeResourcePopulation)
/** Food is an attribution within resident demand, never an additional living cost. */
export const facilityConsumption = (building: Building) => {
  const definition = FACILITIES[building.kind]
  return {
    consumables: building.enabled
      ? facilityPotential(building.kind, building.level).consumables * facilityEfficiency(building)
      : 0,
    energy: building.enabled
      ? facilityPotential(building.kind, building.level).energy * facilityEfficiency(building)
      : 0,
    'energy-source':
      (facilityConversion(building.kind)?.inputs['energy-source'] ?? 0) *
      facilityCapacity(building.kind, building.level) *
      facilityEfficiency(building),
    food: building.staff / BALANCE.lifeResourcePopulation,
  }
}
export const facilityCost = (building: Pick<Building, 'kind' | 'level'>) =>
  Object.fromEntries(
    Object.entries(FACILITIES[building.kind].cost).map(([id, amount]) => [
      id,
      Math.ceil(amount * developmentDemand(building.level + 1).materials),
    ]),
  )
export const colonyOutput = (planet: Planet, harvestedFood = 0) => {
  const production = colonyProduction(planet, harvestedFood)
  const work = (kind: FacilityId) =>
    production.flows
      .filter((flow) =>
        planet.buildings.some((building) => building.id === flow.id && building.kind === kind),
      )
      .reduce((sum, flow) => sum + flow.work, 0)
  const recovery = planet.upgrades.includes('recycling')
    ? Math.min(FACILITY_RULES.maxRecovery, BALANCE.colonyRecyclingRatio)
    : 0
  return {
    ...production,
    demand: lifeDemand(planet.population),
    'energy-source': production.consumed['energy-source'] ?? 0,
    food: production.produced.food ?? 0,
    recovery,
    regeneration: naturalFoodChange(planet),
    research: work('laboratory') * (FACILITIES.laboratory.effects.research ?? 0),
    sharingRange:
      BALANCE.localSharingDistance + work('relay') * (FACILITIES.relay.effects.range ?? 0),
  }
}
export const facilityStatus = (planet: Planet, building: Building) => {
  if (!building.enabled) {
    return '정지'
  }
  const output = colonyOutput(planet)
  if (facilityEfficiency(building) === 0) {
    return '인원 부족'
  }
  if (output.flows.some((flow) => flow.id === building.id && flow.work > 0)) {
    return '가동'
  }
  if (output.active) {
    return '정지'
  }
  return output.lifeSupported && output.energy >= 0 ? '인원 부족' : '전력 부족'
}
