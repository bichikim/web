import {isLargeSatellite} from '../game/generation/satellite-size'
import {mothershipFleet} from '../game/mothership-fleet'
import type {GameState, Planet, SystemId} from '../game/types'
/** Suppresses legacy small moons on the chart while preserving occupied and currently used bodies. */
export const systemPlanets = (
  state: GameState,
  system: SystemId,
  selection: string,
): readonly Planet[] => {
  const used = new Set([
    selection,
    ...mothershipFleet(state).flatMap((ship) => [
      ...(ship.location.kind === 'orbit'
        ? [ship.location.planet]
        : ship.location.kind === 'cruise'
          ? [ship.location.from, ship.location.target]
          : []),
      ...ship.crafts.filter((craft) => craft.status !== 'docked').map((craft) => craft.planet),
    ]),
    ...(state.explorations ?? []).map((event) => event.planet),
    ...state.orders.flatMap((order) => ('planet' in order ? [order.planet] : [])),
  ])
  return state.planets.filter(
    (planet) =>
      planet.system === system &&
      (planet.satellite === undefined ||
        isLargeSatellite(planet) ||
        planet.colony ||
        planet.buildings.length > 0 ||
        used.has(planet.id)),
  )
}
