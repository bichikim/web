import {cargoCapacity, cargoSpace} from './state'
import {type Failure, type GameDraft, RESOURCE_IDS} from './types'
import type {EventEffect} from './events/effect-contract'
export const applyExplorationEffects = (
  state: GameDraft,
  effects: readonly EventEffect[],
): Failure | null => {
  const cargo = {...state.cargo}
  let {energy} = state
  for (const effect of effects) {
    if (effect.kind !== 'quantity') {
      return 'unavailable'
    }
    if (effect.target === 'stock:energy') {
      energy += effect.delta
    } else {
      const resource = RESOURCE_IDS.find((resource) => effect.target === `stock:${resource}`)
      if (resource !== undefined) {
        cargo[resource] += effect.delta
      } else if (!effect.target.startsWith('resolution:')) {
        return 'unavailable'
      }
    }
  }
  if (energy < 0 || RESOURCE_IDS.some((resource) => cargo[resource] < 0)) {
    return 'no-stock'
  }
  const gainedSpace = RESOURCE_IDS.filter((resource) => resource !== 'rare').reduce(
    (total, resource) => total + cargo[resource] - state.cargo[resource],
    0,
  )
  if (gainedSpace > 0 && cargoSpace(state) + gainedSpace > cargoCapacity(state)) {
    return 'capacity'
  }
  state.cargo = cargo
  state.energy = energy
  return null
}
