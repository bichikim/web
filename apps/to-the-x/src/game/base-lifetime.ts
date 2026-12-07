import {BALANCE} from './balance'
import type {Planet} from './types'
/** Independent physical years and a known catastrophe turn; turns are never converted to years. */
export const baseLifetime = (planet: Planet, turn: number) => ({
  turns:
    planet.destroyAtTurn === undefined ? Infinity : Math.max(0, planet.destroyAtTurn - turn + 1),
  years: planet.years,
})
export const longTermEnvironment = (planet: Planet, turn: number): boolean => {
  const lifetime = baseLifetime(planet, turn)
  return lifetime.years >= BALANCE.minimumYears && lifetime.turns >= BALANCE.survivalRequiredTurns
}
