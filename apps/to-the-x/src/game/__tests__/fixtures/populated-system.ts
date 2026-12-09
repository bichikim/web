import {galaxyCatalog} from '../../generation/galaxy'
import {generateSystem} from '../../generation/universe'
import {warpReach} from '../../warp-reach'
import type {GameState} from '../../types'

/** Finds a real reachable multi-planet destination without changing its physical data. */
export const populatedSystem = (state: GameState): string => {
  const target = galaxyCatalog(state).systems.find(
    (marker) =>
      warpReach(state, marker.id).reachable &&
      !state.stars.some((star) => star.system === marker.id) &&
      generateSystem(state.seed, marker.id).planets.filter((planet) => planet.belt === undefined)
        .length >= 2,
  )
  if (target === undefined) {
    throw new Error('Expected a reachable multi-planet fixture')
  }
  return target.id
}
