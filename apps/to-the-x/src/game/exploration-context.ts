import {RESOURCE_NAMES} from './catalog'
import {cargoCapacity, cargoSpace} from './state'
import {BALANCE} from './balance'
import {DEFAULT_PLAYER, type EventTask} from './events/player-context'
import type {EffectContext} from './events/effect-contract'
import {type GameState, type Planet, RESOURCE_IDS} from './types'
const SCORE_MAXIMUM = 10
const score = (value: number) => Math.max(0, Math.min(SCORE_MAXIMUM, value))
export const explorationContext = (state: GameState, planet: Planet, method: EventTask) => {
  const free = Math.max(0, Math.floor(cargoCapacity(state) - cargoSpace(state)))
  const level = score(state.research.completed.length * 2)
  const player = {
    ...DEFAULT_PLAYER,
    artifacts: [],
    current: {
      energy: score((state.energy / Math.max(1, state.generated)) * SCORE_MAXIMUM),
      facility: score(state.hull / SCORE_MAXIMUM),
      food: score((state.cargo.food / Math.max(1, cargoCapacity(state))) * SCORE_MAXIMUM),
      personnel: score(state.professions.crew / 2),
      research: {[method]: level},
    },
  }
  const context: EffectContext = {
    limits: {failure: {gain: 0, loss: 2}, partial: {gain: 4, loss: 2}, success: {gain: 4, loss: 0}},
    world: {
      applied: [],
      information: [],
      locations: [
        {id: 'mothership', kind: 'mothership', name: '모함', owner: 'player'},
        {id: 'location', kind: 'celestial', name: planet.name, owner: 'unknown'},
      ],
      quantities: [
        ...RESOURCE_IDS.filter((resource) => resource !== 'rare').map((resource) => ({
          id: `stock:${resource}`,
          kind: 'stock' as const,
          location: 'mothership',
          maximum: Math.floor(state.cargo[resource]) + free,
          name: RESOURCE_NAMES[resource],
          resource,
          unitValue: 1,
          value: Math.floor(state.cargo[resource]),
        })),
        {
          id: 'stock:energy',
          kind: 'stock',
          location: 'mothership',
          maximum: Math.max(
            Math.floor(state.energy),
            state.modules.battery * BALANCE.batteryCapacity,
          ),
          name: '에너지',
          resource: 'energy',
          unitValue: 1,
          value: Math.floor(state.energy),
        },
        {
          id: `resolution:${method}`,
          kind: 'resolution',
          location: 'location',
          maximum: 1,
          name: method,
          resource: null,
          unitValue: 1,
          value: 0,
        },
      ],
    },
  }
  return {context, player}
}
