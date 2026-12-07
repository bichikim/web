import {BALANCE} from './balance'
import type {GameState, Planet} from './types'

export const cruiseDistance = (
  from: Pick<Planet, 'x' | 'y'>,
  to: Pick<Planet, 'x' | 'y'>,
): number =>
  Math.max(
    BALANCE.cruiseMinimumDistance,
    Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / BALANCE.cruiseDistanceScale),
  )

export const cruiseSpeed = (state: Pick<GameState, 'upgrades'>): number =>
  state.upgrades.includes('navigation') ? BALANCE.navigationMultiplier : 1

export const cruiseEnergy = (state: Pick<GameState, 'upgrades'>, distance: number): number =>
  Math.ceil(Math.max(0, distance) / cruiseSpeed(state))

export const cruiseAllocation = (state: Pick<GameState, 'location' | 'upgrades'>): number => {
  const {location} = state
  return location.kind === 'cruise'
    ? Math.min(location.allocation, cruiseEnergy(state, location.distance))
    : 0
}

export const cruiseLegDistance = (
  state: Pick<GameState, 'location' | 'planets'>,
  target: string,
): number | undefined => {
  const {location} = state
  if (location.kind === 'cruise') {
    return location.target === target ? location.distance : undefined
  }
  if (location.kind !== 'orbit' || location.planet === target) {
    return undefined
  }
  const from = state.planets.find(({id}) => id === location.planet)
  const to = state.planets.find(({id, system}) => id === target && system === location.system)
  return from === undefined || to === undefined ? undefined : cruiseDistance(from, to)
}
