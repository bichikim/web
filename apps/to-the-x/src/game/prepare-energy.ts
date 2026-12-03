import {BALANCE} from './balance'
import {moduleDemand} from './module-demand'
import {MODULES} from './catalog'
import {colonyOutput} from './facilities'
import {constructionBase} from './departure'
import {availableResource, copyGame, operating, spendResources} from './state'
import {type GameDraft, type GameState, INSTALLABLE_MODULES} from './types'
const prepareGroundEnergy = (state: GameDraft): GameState => {
  const base = constructionBase(state)
  const output = base === undefined ? null : colonyOutput(base)
  state.energy = output?.energy ?? 0
  state.generated = output?.generation ?? 0
  state.upkeep = state.generated - state.energy
  state.lifeSupported = state.mothership.kind !== 'ready' && (output?.lifeSupported ?? false)
  state.disabled = [...INSTALLABLE_MODULES].sort()
  state.shields = 0
  return state
}
export const prepareEnergy = (input: GameState): GameState => {
  const state = copyGame(input)
  state.priority = [
    ...state.priority,
    ...[...INSTALLABLE_MODULES].sort().filter((id) => !state.priority.includes(id)),
  ]
  if (state.mothership.kind !== 'ready' || state.hull <= 0) {
    return prepareGroundEnergy(state)
  }
  const reserve = operating(input, 'battery')
    ? Math.min(state.energy, state.modules.battery * BALANCE.batteryCapacity)
    : 0
  const reactors =
    state.paused.includes('reactor') || state.damaged.includes('reactor')
      ? 0
      : BALANCE.reactorSource > 0
        ? Math.min(
            state.modules.reactor,
            Math.floor(availableResource(state, 'energy-source') / BALANCE.reactorSource),
          )
        : state.modules.reactor
  spendResources(state, {'energy-source': reactors * BALANCE.reactorSource})
  const sunlight =
    state.location.kind === 'warp' ||
    state.paused.includes('solar') ||
    state.damaged.includes('solar')
      ? 0
      : state.modules.solar * BALANCE.solarEnergy
  state.generated = reactors * BALANCE.reactorEnergy + sunlight
  state.energy = reserve + state.generated
  const life = Math.ceil((state.population + state.children) / BALANCE.lifeEnergyPopulation)
  state.lifeSupported = state.energy >= life
  state.upkeep = Math.min(life, state.energy)
  state.energy = Math.max(0, state.energy - life)
  state.disabled = []
  for (const module of state.priority) {
    const cost = moduleDemand(module, state.modules[module])
    if (
      state.paused.includes(module) ||
      state.damaged.includes(module) ||
      state.energy < cost.energy ||
      availableResource(state, 'consumables') < cost.consumables
    ) {
      if (state.modules[module] > 0) {
        state.disabled.push(module)
      }
    } else {
      spendResources(state, {consumables: cost.consumables})
      state.energy -= cost.energy
      state.upkeep += cost.energy
    }
  }
  state.shields = operating(state, 'shield') && state.energy > 0 ? BALANCE.shieldCapacity : 0
  return state
}
