import {cruiseEnergy} from './cruise-distance'
import {cruiseFraction, type JourneyClock} from './journey-time'
import {mothershipId} from './mothership-fleet'
import type {GameState, MothershipState} from './types'

/** Standalone saves schedule new windows, so they carry only unsettled travel. */
const standaloneCruise = <Ship extends MothershipState>(ship: Ship, clock: JourneyClock): Ship => {
  const {location} = ship
  const window = clock.cruise[mothershipId(ship)]
  if (location.kind !== 'cruise' || window === undefined) {
    return ship
  }
  // Development voyages are committed as a single completion event.
  const fraction = clock.developmentSpeed ? 0 : cruiseFraction(window, clock.serverNow)
  const distance = Math.max(0, location.distance - window.distance * fraction)
  const consumed = cruiseEnergy(ship, location.distance) - cruiseEnergy(ship, distance)
  return {
    ...ship,
    energy: ship.energy + window.energy - consumed,
    location:
      distance === 0
        ? {kind: 'orbit', planet: location.target, system: location.system}
        : {...location, distance, prepaid: false},
  }
}

export const standaloneCruiseState = (state: GameState, clock?: JourneyClock): GameState =>
  clock === undefined
    ? state
    : {
        ...standaloneCruise(state, clock),
        fleet: state.fleet?.map((ship) => standaloneCruise(ship, clock)),
      }
