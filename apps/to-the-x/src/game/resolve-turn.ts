import {
  mothershipFleet,
  mothershipId,
  selectMothership,
  selectSurvivingMothership,
} from './mothership-fleet'
import {retireMothership} from './retire-mothership'
import {taskProgress} from './task-progress'
import {isSharedTask} from './is-shared-task'
import {advanceGroundConstruction} from './ground-construction'
import {advanceOperations, completeDevelopmentWork} from './advance-operations'
import {type CraftColonyPower, craftColonyPower} from './craft-supply'
import {advanceCrafts} from './crafts'
import {advanceRoute} from './advance-route'
import {cruiseAllocation, cruiseSpeed} from './cruise-distance'
import {systemEncounter} from './generation/encounter'
import {normalizeWorkforce} from './facility-workforce'
import {discoverSystem} from './discovery'
import {systemName} from './presentation'
import {FAILURE_MESSAGES} from './catalog'
import {prepareEnergy} from './economy'
import {executeOrder} from './orders'
import {copyGame, record, totalPopulation} from './state'
import {advancePlanetDisasters} from './planet-disaster'
import {reconcileCommanders} from './commanders'
import {DISCOVERY_LEVELS, type GameDraft, type GameState, type SystemId} from './types'
const arrivalPlanet = (state: GameState, system: SystemId) => {
  const candidates = state.planets.filter((planet) => planet.system === system)
  return (
    candidates.find((planet) => planet.id === state.origin.planet || planet.colony) ?? candidates[0]
  )
}
const arriveSystem = (state: GameDraft, target: SystemId) => {
  discoverSystem(state, target, DISCOVERY_LEVELS.environment, true)
  const destination = arrivalPlanet(state, target)
  state.location = {kind: 'orbit', planet: destination?.id ?? `star:${target}`, system: target}
  record(state, `${systemName(state, target)} 항성계에 도착했다.`, 'discovery')
  if (!state.encountered.includes(target)) {
    state.encountered.push(target)
    state.event = systemEncounter(state, target)
  }
}
export const advanceTravel = (state: GameDraft, fast = false): void => {
  const {location} = state
  if (location.kind === 'warp') {
    arriveSystem(state, location.to)
  } else if (location.kind === 'cruise') {
    if (state.pausedTasks.includes('travel')) {
      return
    }
    const energy = Math.min(cruiseAllocation(state), state.energy)
    state.energy -= energy
    location.distance -= fast && energy > 0 ? location.distance : energy * cruiseSpeed(state)
    if (location.distance <= 0) {
      state.location = {kind: 'orbit', planet: location.target, system: location.system}
      record(state, '목표 행성 궤도에 진입했다.')
    }
  } else {
    advanceRoute(state, fast)
  }
}
const advanceFleetOperations = (initial: GameDraft, mode: 'classic' | 'calendar' | 'fast') => {
  const reference = mothershipId(initial)
  const power: CraftColonyPower =
    mothershipFleet(initial).some(
      (ship) =>
        ship.mothership.kind === 'building' ||
        ship.crafts.some((craft) => craft.status !== 'docked' && craft.status !== 'abandoned'),
    ) || initial.planets.some((planet) => (planet.groundConstruction?.length ?? 0) > 0)
      ? craftColonyPower(initial)
      : new Map()
  let state = initial
  const fleet = mothershipFleet(initial)
  const harvested = new Map<string, number>()
  if (mode !== 'fast') {
    // Resolve fleet extraction before any planet replenishes its stock.
    for (const {shipId: id} of fleet) {
      state = selectMothership(state, id)! as GameDraft
      if (mode === 'classic' || state.location.kind === 'orbit') {
        advanceTravel(state)
      }
      advanceCrafts(state, power, harvested)
    }
  }
  for (const {shipId: id} of fleet) {
    state = selectMothership(state, id)! as GameDraft
    const scope = id === reference ? 'all' : 'ship'
    if (mode === 'fast') {
      if (state.location.kind === 'orbit') {
        advanceTravel(state, true)
      }
      const wasReady = state.mothership.kind === 'ready'
      completeDevelopmentWork(state, scope, power)
      if (!wasReady && state.mothership.kind === 'ready') {
        state = prepareEnergy(state) as GameDraft
      }
    } else {
      advanceOperations(state, scope, power, harvested)
    }
  }
  const selected = selectMothership(state, reference)! as GameDraft
  advanceGroundConstruction(selected, power, mode === 'fast')
  return selected
}
export const completeFastWork = (state: GameState): GameState => {
  if (state.phase === 'lost') {
    return state
  }
  const next = advanceFleetOperations(copyGame(state), 'fast')
  next.planets = next.planets.map(normalizeWorkforce)
  return next
}

export const resolveTurn = (
  input: GameState,
  calendar = false,
): {state: GameState; survived: boolean} => {
  if (input.phase === 'lost') {
    return {state: input, survived: true}
  }
  let resolved: GameState = {...input, orders: []}
  for (const order of input.orders) {
    const result = executeOrder(resolved, order)
    if (result.ok) {
      resolved = result.state
    } else {
      const draft = copyGame(resolved)
      record(draft, FAILURE_MESSAGES[result.reason], 'warning')
      resolved = draft
    }
  }
  let state = copyGame(resolved)
  const reference = mothershipId(state)
  state = advanceFleetOperations(state, calendar ? 'calendar' : 'classic')
  const ships = mothershipFleet(state).map((ship) => ship.shipId)
  advancePlanetDisasters(state)
  if (state.phase === 'home' && state.turn >= state.homeDeadline) {
    state.phase = 'journey'
  }
  for (const id of ships) {
    state = selectMothership(state, id)! as GameDraft
    retireMothership(state)
    const tasks = new Set(taskProgress(state).map((task) => task.id))
    state.pausedTasks = state.pausedTasks.filter((task) => tasks.has(task))
  }
  state = selectMothership(state, reference)! as GameDraft
  const shared = new Set(
    taskProgress(state)
      .filter((task) => isSharedTask(task.id))
      .map((task) => task.id),
  )
  state.sharedPausedTasks = state.sharedPausedTasks.filter((task) => shared.has(task))
  state.turn += 1
  state.planets = state.planets.map(normalizeWorkforce)
  for (const id of ships) {
    state = prepareEnergy(selectMothership(state, id)!) as GameDraft
  }
  const next = {
    ...selectSurvivingMothership(state, reference),
    populationChange: totalPopulation(state) - totalPopulation(resolved),
  }
  return {
    state: reconcileCommanders(next),
    survived: totalPopulation(next) >= totalPopulation(resolved),
  }
}
