import {mothershipFleet} from './mothership-fleet'
import type {Craft, GameState, SystemId} from './types'
export const systemCrafts = (state: GameState, system: SystemId): readonly Craft[] => {
  const planets = new Set(
    state.planets.filter((planet) => planet.system === system).map((planet) => planet.id),
  )
  return mothershipFleet(state)
    .flatMap((ship) => ship.crafts)
    .filter(
      (craft) =>
        craft.status !== 'docked' &&
        craft.hull > 0 &&
        craft.planet !== null &&
        planets.has(craft.planet),
    )
}
