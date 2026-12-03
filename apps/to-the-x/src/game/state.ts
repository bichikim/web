import {shipWorkEnergy} from './order-energy'
import {cruiseAllocation} from './cruise-distance'
import {activeShipBuildJobs, shipBuildCapacity} from './construction-workforce'
import {shipJobFacility} from './production-slots'
import {groundWorkEnergy} from './ground-power'
import {connectedMotherships} from './connected-motherships'
import {mothershipFleet} from './mothership-fleet'
import {
  baseSharingPoint,
  canExchange,
  type SharingPoint,
  shipSharingPoint,
} from './resource-sharing'
const MAX_LOG_ENTRIES = 80
const RANDOM_MULTIPLIER = 1664525
const RANDOM_INCREMENT = 1013904223
const RANDOM_RANGE = 4294967296
import {BALANCE} from './balance'
import {MODULES} from './catalog'
import {
  type GameDraft,
  type GameState,
  type JournalEntry,
  RESOURCE_IDS,
  type ResourceId,
  type Resources,
  type SystemId,
} from './types'
export const copyGame = (state: GameState): GameDraft => structuredClone(state) as GameDraft
export const currentSystem = (state: Pick<GameState, 'location'>): SystemId | null =>
  state.location.kind === 'warp' ? null : state.location.system
export const totalPopulation = (state: GameState) =>
  mothershipFleet(state).reduce((total, ship) => total + ship.population + ship.children, 0) +
  state.planets
    .filter((planet) => planet.colony)
    .reduce((total, planet) => total + planet.population, 0)
export const moduleSpace = (state: GameState) =>
  Object.entries(state.modules).reduce(
    (sum, [id, count]) => sum + MODULES[id as keyof typeof MODULES].space * count,
    0,
  )
export const cargoSpace = (state: GameState) =>
  RESOURCE_IDS.filter((key) => key !== 'rare').reduce((total, key) => total + state.cargo[key], 0) +
  state.sources.food +
  state.sources.metal +
  state.sources['energy-source']
export const cargoCapacity = (state: GameState) =>
  BALANCE.cargoBase + state.modules.storage * BALANCE.cargoModule
export const populationCapacity = (state: GameState) =>
  BALANCE.habitatCapacity + state.modules.habitat * BALANCE.habitatCapacity
export const operating = (state: GameState, module: keyof typeof MODULES) =>
  state.modules[module] > 0 &&
  !state.paused.includes(module) &&
  !state.disabled.includes(module) &&
  !state.damaged.includes(module)
export const nearbyBases = (
  state: GameState,
  origin: SharingPoint | null = shipSharingPoint(state, state),
) =>
  state.planets.filter(
    (planet) =>
      planet.colony &&
      (planet.destroyAtTurn === undefined || state.turn <= planet.destroyAtTurn) &&
      canExchange(origin, baseSharingPoint(planet)),
  )
export const availableResource = (state: GameState, resource: ResourceId) =>
  (state.hull > 0 ? state.cargo[resource] : 0) +
  connectedMotherships(state).reduce((total, ship) => total + ship.cargo[resource], 0) +
  nearbyBases(state).reduce((total, planet) => total + planet.warehouse[resource], 0)
/** Population reachable from the current reference mothership through automatic transport. */
export const availablePopulation = (state: GameState) =>
  state.population +
  state.children +
  connectedMotherships(state).reduce((total, ship) => total + ship.population + ship.children, 0) +
  nearbyBases(state).reduce((total, planet) => total + planet.population, 0)
const groundReserve = (state: GameState): number => {
  const {location} = state
  if (location.kind !== 'orbit' || (state.mothership.kind === 'ready' && state.hull > 0)) {
    return 0
  }
  const base = state.planets.find((planet) => planet.id === location.planet && planet.colony)
  return base === undefined ? 0 : groundWorkEnergy(state, base)
}
export const recurringEnergy = (state: GameState) => {
  const active = new Set(activeShipBuildJobs(state).map(({id}) => id))
  return (
    (state.pausedTasks.includes(`route:${state.routeTask?.target}`)
      ? 0
      : (state.routeTask?.allocation ?? 0)) +
    (state.constructionJobs ?? []).reduce(
      (total, job) =>
        total +
        (!state.pausedTasks.includes(job.id) &&
        (shipJobFacility(job.module) === 'shipyard' || active.has(job.id))
          ? shipWorkEnergy(job.module)
          : 0),
      0,
    ) +
    (state.construction !== null &&
    !state.pausedTasks.includes('construction') &&
    (shipJobFacility(state.construction.module) === 'shipyard' || shipBuildCapacity(state) > 0)
      ? BALANCE.workEnergy
      : 0) +
    groundReserve(state) +
    (state.pausedTasks.includes('travel') ||
    (state.location.kind === 'cruise' && state.location.prepaid)
      ? 0
      : cruiseAllocation(state))
  )
}
export const spendableEnergy = (state: GameState) =>
  Math.max(0, state.energy - recurringEnergy(state))
export const spendEnergy = (state: GameDraft, amount: number) => {
  if (spendableEnergy(state) < amount) {
    return false
  }
  state.energy -= amount
  return true
}
export const spendWarehouseResources = (
  warehouse: GameDraft['cargo'],
  cost: Partial<Resources>,
): boolean => {
  if (RESOURCE_IDS.some((resource) => warehouse[resource] < (cost[resource] ?? 0))) {
    return false
  }
  for (const resource of RESOURCE_IDS) {
    warehouse[resource] -= cost[resource] ?? 0
  }
  return true
}
export const spendResources = (state: GameDraft, cost: Partial<Resources>) => {
  const entries = RESOURCE_IDS.filter((resource) => (cost[resource] ?? 0) > 0)
  if (!entries.every((resource) => availableResource(state, resource) >= (cost[resource] ?? 0))) {
    return false
  }
  for (const resource of entries) {
    let remaining = cost[resource] ?? 0
    const onboard = state.hull > 0 ? Math.min(remaining, state.cargo[resource]) : 0
    state.cargo[resource] -= onboard
    remaining -= onboard
    for (const ship of connectedMotherships(state)) {
      const shared = state.fleet?.find((entry) => entry.shipId === ship.shipId)
      if (shared !== undefined) {
        const amount = Math.min(remaining, shared.cargo[resource])
        shared.cargo[resource] -= amount
        remaining -= amount
      }
    }
    for (const base of nearbyBases(state)) {
      const planet = state.planets.find((entry) => entry.id === base.id)
      if (planet !== undefined) {
        const take = Math.min(remaining, planet.warehouse[resource])
        planet.warehouse[resource] -= take
        remaining -= take
      }
    }
  }
  return true
}
export const record = (state: GameDraft, text: string, tone: JournalEntry['tone'] = 'info') => {
  state.log = [...state.log, {text, tone, turn: state.turn}].slice(-MAX_LOG_ENTRIES)
}
export const randomNumber = (state: GameDraft) => {
  state.random =
    (Math.imul(state.random, RANDOM_MULTIPLIER) + RANDOM_INCREMENT + RANDOM_RANGE) % RANDOM_RANGE
  return state.random / RANDOM_RANGE
}
