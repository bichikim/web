import {canExchange, shipSharingPoint} from './resource-sharing'
import type {FleetMothership, GameState} from './types'
export const connectedMotherships = (state: GameState): readonly FleetMothership[] => {
  const origin = shipSharingPoint(state, state)
  return (state.fleet ?? []).filter(
    (ship) =>
      ship.mothership.kind === 'ready' &&
      ship.hull > 0 &&
      canExchange(origin, shipSharingPoint(state, ship)),
  )
}
