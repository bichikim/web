import {beginExploration} from './begin-exploration'
import {type ProductionFlow, resolveProduction} from './core/resolve-production'
import {CONVERSIONS} from './core/resources'
import {
  type CraftColonyPower,
  craftColonyPower,
  craftSharingPoint,
  supplyCraft,
} from './craft-supply'
import {sustainableFoodYield} from './natural-food-change'
import {BALANCE} from './balance'
import {SETTINGS} from './settings/current'
import {harvestFlow} from './harvest-amount'
import {EMPTY_RESOURCES} from './catalog'
import {canExchange, shipSharingPoint} from './resource-sharing'
import {cargoCapacity, cargoSpace, operating, record} from './state'
import {type Craft, type GameDraft, RESOURCE_IDS} from './types'
type CraftDraft = GameDraft['crafts'][number]
type PlanetDraft = GameDraft['planets'][number]
export const createCraft = (id: string, name: string, role: Craft['role']): Craft => ({
  allocation: SETTINGS.initial.craft.allocation,
  energy: 0,
  hold: {...EMPTY_RESOURCES},
  hull: SETTINGS.initial.craft.hull,
  id,
  job: null,
  name,
  planet: null,
  remaining: 0,
  role,
  status: 'docked',
  sustainable: true,
})
const unloadCraft = (state: GameDraft, craft: CraftDraft) => {
  let space = Math.max(0, cargoCapacity(state) - cargoSpace(state))
  for (const resource of RESOURCE_IDS) {
    const amount = Math.min(space, craft.hold[resource])
    state.cargo[resource] += amount
    craft.hold[resource] -= amount
    space -= amount
  }
}
const advanceFlight = (state: GameDraft, craft: CraftDraft) => {
  if (craft.energy < BALANCE.travelEnergy) {
    return
  }
  craft.energy -= BALANCE.travelEnergy
  craft.remaining = Math.max(0, craft.remaining - 1)
  if (craft.remaining > 0) {
    return
  }
  if (craft.status === 'outbound') {
    craft.status = 'working'
    record(state, `${craft.name}이 임무 위치에 도착했다.`)
    return
  }
  craft.status = 'docked'
  record(state, `${craft.name} 귀환·격납 완료.`)
  craft.planet = null
  craft.job = null
}
const advanceSurvey = (state: GameDraft, craft: CraftDraft, planet: PlanetDraft) => {
  if (craft.energy < BALANCE.scoutEnergy) {
    return
  }
  if (!operating(state, 'exploration')) {
    return
  }
  beginExploration(state, planet)
  craft.energy -= BALANCE.scoutEnergy
  planet.surveyed = true
  record(
    state,
    `${planet.name} 현지 조사 완료. 환경 ${Math.round(planet.habitat * BALANCE.percent)}%, 지속 가능 ${planet.years}년.`,
    'discovery',
  )
  craft.status = 'returning'
  craft.remaining = SETTINGS.operations.craftReturnTurns
}
const advanceHarvest = (
  state: GameDraft,
  craft: CraftDraft,
  planet: PlanetDraft,
  flow: ProductionFlow | undefined,
) => {
  const resource = craft.job
  if (resource === null || resource === 'survey') {
    return
  }
  const amount = flow?.produced[resource] ?? 0
  craft.energy -= flow?.consumed.energy ?? 0
  craft.hold[resource] += amount
  planet.deposits[resource] -= amount
  if (planet.drones === 'sleeping' && amount * BALANCE.energyPerResource > BALANCE.droneThreshold) {
    planet.drones = 'awake'
    record(state, '채집 활동이 잠든 드론을 깨웠다.', 'warning')
  }
  if (planet.drones === 'awake') {
    craft.hull = Math.max(0, craft.hull - BALANCE.droneDamage)
  }
  if (craft.hull === 0) {
    craft.status = 'abandoned'
    record(state, `${craft.name}을 잃었다. 인계 전 채집물도 현지에 남았다.`, 'warning')
  }
}
const transmitHarvest = (state: GameDraft, craft: CraftDraft, planet: PlanetDraft | undefined) => {
  if (
    craft.role === 'miner' &&
    craft.status === 'working' &&
    craft.hull > 0 &&
    planet !== undefined &&
    state.mothership.kind === 'ready' &&
    state.hull > 0 &&
    canExchange(craftSharingPoint(planet), shipSharingPoint(state, state))
  ) {
    unloadCraft(state, craft)
  }
}
const prepareCrafts = (state: GameDraft, power: CraftColonyPower) => {
  const supplied = new Set<string>()
  for (const craft of state.crafts) {
    const planet = state.planets.find((entry) => entry.id === craft.planet)
    transmitHarvest(state, craft, planet)
    if (craft.hull > 0 && !state.pausedTasks.includes(`craft:${craft.id}:${craft.status}`)) {
      const demand = craftDemand(state, craft, planet)
      if (demand !== null && supplyCraft(state, craft, power, demand)) {
        supplied.add(craft.id)
      }
    }
  }
  return supplied
}
const craftDemand = (state: GameDraft, craft: CraftDraft, planet: PlanetDraft | undefined) => {
  switch (craft.status) {
    case 'docked':
    case 'abandoned':
      return null
    case 'outbound':
    case 'returning':
      return {energy: BALANCE.travelEnergy, minimumEnergy: BALANCE.travelEnergy}
    case 'working': {
      if (planet === undefined) {
        return null
      }
      if (craft.job === 'survey') {
        return operating(state, 'exploration')
          ? {energy: BALANCE.scoutEnergy, minimumEnergy: BALANCE.scoutEnergy}
          : null
      }
      const flow = harvestFlow({...craft, energy: BALANCE.vesselEnergy}, planet)
      const energy = flow?.consumed.energy ?? 0
      return energy > 0
        ? {energy, minimumEnergy: Math.min(energy, BALANCE.energyPerResource)}
        : null
    }
  }
}
const MAX_MISSION_STAGES = 3
export const completeCraftMissions = (state: GameDraft, power: CraftColonyPower): void => {
  for (const craft of state.crafts) {
    const planet = state.planets.find((entry) => entry.id === craft.planet)
    for (let step = 0; step < MAX_MISSION_STAGES; step += 1) {
      const {status} = craft
      if (
        craft.hull <= 0 ||
        state.pausedTasks.includes(`craft:${craft.id}:${status}`) ||
        !(
          status === 'outbound' ||
          status === 'returning' ||
          (status === 'working' && craft.job === 'survey')
        )
      ) {
        break
      }
      const demand = craftDemand(state, craft, planet)
      if (demand === null || !supplyCraft(state, craft, power, demand)) {
        break
      }
      if (status === 'working' && planet !== undefined) {
        advanceSurvey(state, craft, planet)
      } else {
        craft.remaining = 1
        advanceFlight(state, craft)
      }
    }
  }
}
export const advanceCrafts = (
  state: GameDraft,
  power: CraftColonyPower = craftColonyPower(state),
  harvested = new Map<string, number>(),
) => {
  const supplied = prepareCrafts(state, power)
  const flows = new Map<string, ProductionFlow>()
  for (const planet of state.planets) {
    const selected = state.crafts.filter(
      (craft) =>
        craft.status === 'working' &&
        supplied.has(craft.id) &&
        craft.planet === planet.id &&
        craft.job !== 'survey' &&
        craft.job !== null,
    )
    const requests = selected.map((craft) => ({
      conversion:
        CONVERSIONS[
          craft.job === 'metal'
            ? 'portable-metal'
            : craft.job === 'food'
              ? 'portable-food'
              : 'portable-energy-source'
        ],
      id: craft.id,
      sustainable: craft.job === 'food' && craft.sustainable,
      work: harvestFlow(craft, planet)?.work ?? 0,
    }))
    const demand = requests.reduce(
      ({managed, unrestricted}, {conversion, sustainable, work}) => {
        const food = (conversion.inputs['food-source'] ?? 0) * work
        return sustainable
          ? {managed: managed + food, unrestricted}
          : {managed, unrestricted: unrestricted + food}
      },
      {managed: 0, unrestricted: 0},
    )
    const budget = sustainableFoodYield(planet, harvested.get(planet.id) ?? 0, demand.unrestricted)
    const sustainableShare = demand.managed > budget ? budget / demand.managed : 1
    const result = resolveProduction(
      {
        energy: selected.reduce((sum, craft) => sum + craft.energy, 0),
        'energy-source': planet.deposits['energy-source'],
        'food-source': planet.deposits.food,
        'metal-ore': planet.deposits.metal,
      },
      requests.map(({sustainable, ...request}) => ({
        ...request,
        work: request.work * (sustainable ? sustainableShare : 1),
      })),
    )
    const activity = result.flows.reduce((sum, flow) => sum + (flow.consumed.energy ?? 0), 0)
    if (planet.drones === 'sleeping' && activity > BALANCE.droneThreshold) {
      planet.drones = 'awake'
      record(state, '채집 활동이 잠든 드론을 깨웠다.', 'warning')
    }
    result.flows.forEach((flow) => flows.set(flow.id, flow))
    const food = result.flows.reduce((sum, flow) => sum + (flow.consumed['food-source'] ?? 0), 0)
    if (food > 0) {
      harvested.set(planet.id, (harvested.get(planet.id) ?? 0) + food)
    }
  }
  for (const craft of state.crafts) {
    const planet = state.planets.find((entry) => entry.id === craft.planet)
    if (craft.status === 'abandoned') {
      craft.hull = Math.max(0, craft.hull - BALANCE.driftDecay)
    } else if (
      supplied.has(craft.id) &&
      (craft.status === 'outbound' || craft.status === 'returning')
    ) {
      advanceFlight(state, craft)
    } else if (craft.status === 'working' && planet !== undefined && supplied.has(craft.id)) {
      if (craft.job === 'survey') {
        advanceSurvey(state, craft, planet)
      } else {
        advanceHarvest(state, craft, planet, flows.get(craft.id))
        transmitHarvest(state, craft, planet)
      }
    }
    if (craft.status === 'docked') {
      unloadCraft(state, craft)
    }
  }
  return harvested
}
