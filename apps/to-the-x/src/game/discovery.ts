import {COMMAND_ENERGY, orderEnergy} from './order-energy'
import {BALANCE} from './balance'
import {galaxyCatalog, systemDistance} from './generation/galaxy'
import {generateSystem} from './generation/universe'
import {generateSystemStar} from './generation/system-star'
import {currentSystem, operating, record, spendEnergy} from './state'
import {
  DISCOVERY_LEVELS,
  type DiscoveryLevel,
  type Failure,
  type GameDraft,
  type GameState,
  type Planet,
  type SystemDiscovery,
  type SystemId,
} from './types'
export type ExecutionMode = 'commit' | 'preview'
export const SCAN = {energy: COMMAND_ENERGY.analyze, maximumLevel: 3, range: 30} as const
export interface ScannerCapability {
  readonly level: 0 | DiscoveryLevel
  readonly range: number
}
export const scannerCapability = (state: GameState): ScannerCapability => {
  const count =
    state.mothership.kind === 'ready' && operating(state, 'observatory')
      ? state.modules.observatory
      : 0
  const level = count > 0 ? SCAN.maximumLevel : 0
  return {
    level,
    range:
      count *
      SCAN.range *
      (state.upgrades.includes('navigation') ? BALANCE.navigationMultiplier : 1),
  }
}
export const discoveryLevel = (state: GameState, system: SystemId) =>
  state.discoveries.find((entry) => entry.system === system)?.level ?? 0
export const planetEnvironmentKnown = (
  state: GameState,
  planet: Pick<Planet, 'surveyed' | 'system'>,
): boolean =>
  planet.surveyed || discoveryLevel(state, planet.system) >= DISCOVERY_LEVELS.environment
/** Materializes missing data once; later visits preserve resources, facilities and survey results. */
export const discoverSystem = (
  state: GameDraft,
  system: SystemId,
  level: SystemDiscovery['level'],
  visited = false,
) => {
  const marker = galaxyCatalog(state).byId.get(system)
  if (marker === undefined) {
    return
  }
  const previous = state.discoveries.find((entry) => entry.system === system)
  const next = Math.max(previous?.level ?? 0, level) as SystemDiscovery['level']
  if (
    next >= 2 &&
    (previous?.level ?? 0) < 2 &&
    !state.planets.some((planet) => planet.system === system)
  ) {
    const generated = generateSystem(
      state.seed,
      system,
      state.stars.find((star) => star.system === system),
    )
    state.planets.push(...(structuredClone(generated.planets) as GameDraft['planets']))
    if (!state.stars.some((star) => star.system === system)) {
      state.stars.push(structuredClone(generated.star) as GameDraft['stars'][number])
    }
  } else if (!state.stars.some((star) => star.system === system)) {
    state.stars.push(
      structuredClone(generateSystemStar(state.seed, system)) as GameDraft['stars'][number],
    )
  }
  if (previous === undefined) {
    state.discoveries.push({level: next, system, visited})
  } else {
    previous.level = next
    previous.visited ||= visited
  }
}
export const analyzeSystem = (
  state: GameDraft,
  target: SystemId,
  mode: ExecutionMode,
): Failure | null => {
  const origin = currentSystem(state)
  const scanner = scannerCapability(state)
  if (origin === null || scanner.level === 0 || !galaxyCatalog(state).byId.has(target)) {
    return 'unavailable'
  }
  if (systemDistance(state, origin, target) > scanner.range) {
    return 'out-of-range'
  }
  if (discoveryLevel(state, target) >= scanner.level) {
    return 'completed'
  }
  if (!spendEnergy(state, orderEnergy(state, {target, type: 'analyze'}).immediate)) {
    return 'no-energy'
  }
  if (mode === 'commit') {
    discoverSystem(state, target, scanner.level)
    record(
      state,
      `${galaxyCatalog(state).byId.get(target)?.name} 항성계 분석 완료 · 정밀도 ${scanner.level}`,
      'discovery',
    )
  }
  return null
}
