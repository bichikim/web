import {SYSTEM_CENTER} from './generation/layout'
import {BALANCE} from './balance'
import {colonyOutput} from './facilities'
import type {GameState, MothershipState, Planet} from './types'
export interface SharingPoint {
  readonly system: string
  readonly x: number
  readonly y: number
  readonly range: number
}
export const baseSharingPoint = (planet: Planet): SharingPoint => ({
  range: planet.upgrades.includes('logistics') ? Infinity : colonyOutput(planet).sharingRange,
  system: planet.system,
  x: planet.x,
  y: planet.y,
})
export const shipSharingPoint = (state: GameState, ship: MothershipState): SharingPoint | null => {
  if (ship.location.kind !== 'orbit') {
    return null
  }
  const {location} = ship
  const planet = state.planets.find((entry) => entry.id === location.planet)
  if (planet === undefined && location.planet !== `star:${location.system}`) {
    return null
  }
  return {
    range: ship.upgrades.includes('logistics') ? Infinity : BALANCE.localSharingDistance,
    system: location.system,
    x: planet?.x ?? SYSTEM_CENTER.x,
    y: planet?.y ?? SYSTEM_CENTER.y,
  }
}
/** A transport endpoint can carry goods both ways; no transitive relay through another endpoint is assumed. */
export const canExchange = (left: SharingPoint | null, right: SharingPoint | null): boolean =>
  left !== null &&
  right !== null &&
  left.system === right.system &&
  Math.hypot(left.x - right.x, left.y - right.y) <= Math.max(left.range, right.range)
