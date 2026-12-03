import {stationId, stationName} from '../game/orbital-station'
import {mothershipId, mothershipName} from '../game/mothership-fleet'
import {availableActions} from '../game/available-actions'
import {galaxyCatalog, systemDistance} from '../game/generation/galaxy'
import {discoveryLevel, scannerCapability} from '../game/discovery'
import {currentSystem} from '../game/state'
import {warpReach} from '../game/warp-reach'
import {isOrderReserved} from '../game/is-order-reserved'
import type {GameState, Order, SystemId} from '../game/types'
import {systemCommand, yardCommand} from './command-scope'
import type {CommandOption} from './command'

interface DestinationCache {
  readonly seed: number
  readonly galaxy: GameState['galaxy']
  readonly origin: SystemId
  readonly options: readonly CommandOption[]
}
let destinationCache: DestinationCache | undefined
const CACHE = new WeakMap<GameState, Map<Order['type'], readonly CommandOption[]>>()
const systemOptions = (state: GameState, origin: SystemId): readonly CommandOption[] => {
  if (
    destinationCache?.seed === state.seed &&
    destinationCache.galaxy === state.galaxy &&
    destinationCache.origin === origin
  ) {
    return destinationCache.options
  }
  const options = galaxyCatalog(state)
    .systems.filter((system) => system.id !== origin)
    .map((system) => ({distance: systemDistance(state, origin, system.id), system}))
    .sort((first, second) => first.distance - second.distance)
    .map(({system}) => ({label: system.name, value: system.id}))
  destinationCache = {galaxy: state.galaxy, options, origin, seed: state.seed}
  return options
}
const stellarTargets = (state: GameState, action: Order['type']): readonly CommandOption[] => {
  const origin = currentSystem(state)
  if (origin === null || state.mothership.kind !== 'ready') {
    return []
  }
  const scanner = scannerCapability(state)
  const candidates = systemOptions(state, origin).filter((option) => {
    switch (action) {
      case 'analyze':
        return (
          scanner.level > 0 &&
          systemDistance(state, origin, option.value) <= scanner.range &&
          discoveryLevel(state, option.value) < scanner.level &&
          !isOrderReserved(state, {target: option.value, type: 'analyze'})
        )
      case 'warp':
        return warpReach(state, option.value).reachable
      case 'route':
        return !state.routes.some(
          (route) =>
            ((route.from === origin && route.to === option.value) ||
              (route.to === origin && route.from === option.value)) &&
            route.progress >= route.required,
        )
      default:
        return false
    }
  })
  // Target-specific constraints are checked above; equipment, crew and energy are shared by the remaining candidates.
  const [first] = candidates
  return first !== undefined && availableActions(state, first.value).includes(action)
    ? candidates
    : []
}
const collectTargets = (state: GameState, action: Order['type']): readonly CommandOption[] => {
  if (yardCommand(action)) {
    const ship = mothershipId(state)
    return [
      ...state.planets
        .filter(
          (planet) =>
            planet.orbitalStation && availableActions(state, stationId(planet.id)).includes(action),
        )
        .map((planet) => ({label: stationName(planet), value: stationId(planet.id)})),
      ...(availableActions(state, ship).includes(action)
        ? [{label: mothershipName(state), value: ship}]
        : []),
    ]
  }
  if (systemCommand(action)) {
    return stellarTargets(state, action)
  }
  if (action === 'station') {
    return state.planets
      .filter((planet) => planet.colony && availableActions(state, planet.id).includes(action))
      .map((planet) => ({label: planet.name, value: planet.id}))
  }
  const system = currentSystem(state)
  return state.planets
    .filter((planet) => planet.system === system)
    .flatMap((planet) => [
      {label: planet.name, value: planet.id},
      ...(planet.orbitalStation ? [{label: stationName(planet), value: stationId(planet.id)}] : []),
    ])
    .filter(({value}) => availableActions(state, value).includes(action))
}
/** Lists targets with an available action, including travel awaiting an energy charge. */
export const targetOptions = (
  state: GameState,
  action: Order['type'],
): readonly CommandOption[] => {
  const entries = CACHE.get(state) ?? new Map<Order['type'], readonly CommandOption[]>()
  const cached = entries.get(action)
  if (cached !== undefined) {
    return cached
  }
  const options = collectTargets(state, action)
  entries.set(action, options)
  CACHE.set(state, entries)
  return options
}
