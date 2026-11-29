import type {EncounterId, GameState, SystemId} from '../types'
import {createRandom} from './random'
const REFUGEE_CHANCE = 0.2
const ARCHIVE_THRESHOLD = 0.35
/** Arrival encounters depend on generated hazards and a system-local random stream, not a named location. */
export const systemEncounter = (state: GameState, system: SystemId): EncounterId | null => {
  if (state.planets.some((planet) => planet.system === system && planet.drones !== 'none')) {
    return 'drones'
  }
  const roll = createRandom(state.seed, `encounter:${system}`)()
  return roll < REFUGEE_CHANCE ? 'refugees' : roll < ARCHIVE_THRESHOLD ? 'archive' : null
}
