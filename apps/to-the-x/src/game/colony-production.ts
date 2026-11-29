import {populationMinimum} from './population-minimum'
import {BALANCE} from './balance'
import {
  type ProductionFlow,
  type ProductionRequest,
  resolveProduction,
} from './core/resolve-production'
import {type ResourceAmounts} from './core/resources'
import {facilityCapacity, facilityOperation} from './facility-potential'
import {facilityEfficiency} from './facility-efficiency'
import {naturalFoodChange} from './natural-food-change'
import type {Building, Planet} from './types'
const EQUILIBRIUM_REFERENCE = 255
const SOLAR_EXPONENT = 4
export interface ColonyProduction {
  readonly flows: readonly ProductionFlow[]
  readonly consumed: ResourceAmounts
  readonly produced: ResourceAmounts
  readonly generation: number
  readonly energy: number
  readonly energyBalance: number
  readonly lifeSupported: boolean
  readonly habitat: number
  readonly minimum: number
  readonly active: boolean
}
/** Insolation in Earth-orbit units, derived from the same equilibrium-temperature model. */
export const insolation = (planet: Planet): number =>
  planet.formation === null
    ? 1
    : ((planet.formation.stellarTemperature ?? planet.formation.temperature) /
        EQUILIBRIUM_REFERENCE) **
      SOLAR_EXPONENT
const request = (planet: Planet, building: Building): ProductionRequest => {
  const conversion = facilityOperation(building.kind, building.level, planet)
  return {
    conversion,
    id: building.id,
    work:
      facilityCapacity(building.kind, building.level) *
      facilityEfficiency(building) *
      (building.kind === 'solar' ? insolation(planet) : 1),
  }
}
const summarize = (
  flows: readonly ProductionFlow[],
  field: 'consumed' | 'produced',
): ResourceAmounts =>
  Object.fromEntries(
    [...new Set(flows.flatMap((flow) => Object.keys(flow[field])))].map((id) => [
      id,
      flows.reduce((sum, flow) => sum + (flow[field][id as keyof ResourceAmounts] ?? 0), 0),
    ]),
  )
/** Power, essential services and production are explicit phases using the same conversion allocator. */
export const colonyProduction = (planet: Planet, harvestedFood = 0): ColonyProduction => {
  const requests = planet.buildings
    .filter((building) => building.enabled)
    .map((building) => request(planet, building))
  const source: ResourceAmounts = {
    ...planet.warehouse,
    energy: 0,
    'energy-source':
      planet.deposits['energy-source'] +
      planet.sources['energy-source'] +
      planet.warehouse['energy-source'],
    'food-source': planet.deposits.food + planet.sources.food,
    'metal-ore': planet.deposits.metal + planet.sources.metal,
    starlight: requests
      .filter((entry) => (entry.conversion.outputs.energy ?? 0) > 0)
      .reduce((sum, entry) => sum + (entry.conversion.inputs.starlight ?? 0) * entry.work, 0),
  }
  const power = resolveProduction(
    source,
    requests.filter((entry) => (entry.conversion.outputs.energy ?? 0) > 0),
  )
  const generation = power.inventory.energy ?? 0
  const life = Math.ceil(planet.population / BALANCE.lifeEnergyPopulation)
  const lifeSupported = generation >= life
  const available = {...power.inventory, energy: Math.max(0, generation - life)}
  const utility = resolveProduction(
    available,
    requests
      .filter((entry) => Object.keys(entry.conversion.outputs).length === 0)
      .map((entry) => ({...entry, work: lifeSupported ? entry.work : 0})),
  )
  const habitat = Math.min(
    1,
    planet.habitat + (planet.upgrades.includes('cultivation') ? BALANCE.habitatResearchBonus : 0),
  )
  const minimum = populationMinimum(habitat)
  const active = lifeSupported && planet.population >= minimum
  const growth = Math.max(0, naturalFoodChange(planet))
  const production = resolveProduction(
    {
      ...utility.inventory,
      'food-source':
        planet.sources.food + Math.min(planet.deposits.food, Math.max(0, growth - harvestedFood)),
    },
    requests
      .filter(
        (entry) =>
          Object.keys(entry.conversion.outputs).length > 0 &&
          (entry.conversion.outputs.energy ?? 0) === 0,
      )
      .map((entry) => ({...entry, work: active ? entry.work : 0})),
  )
  const flows = [...power.flows, ...utility.flows, ...production.flows]
  const energy = production.inventory.energy ?? 0
  return {
    active,
    consumed: summarize(flows, 'consumed'),
    energy,
    energyBalance: energy - Math.max(0, life - generation),
    flows,
    generation,
    habitat,
    lifeSupported,
    minimum,
    produced: summarize(flows, 'produced'),
  }
}
