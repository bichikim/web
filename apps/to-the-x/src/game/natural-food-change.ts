import type {NaturalFood} from './types'
import {naturalChange} from './core/natural-change'
interface FoodSource {
  readonly deposits: {
    readonly food: number
  }
  readonly naturalFood?: NaturalFood
  readonly regeneration: number
}
/** Signed natural change before harvesting/capacity limits; zero stock requires restoration. */
export const naturalFoodChange = (planet: FoodSource): number => {
  return naturalChange({
    amount: planet.deposits.food,
    decay: planet.regeneration,
    growth: planet.regeneration,
    minimum: planet.naturalFood?.minimum ?? 0,
  })
}

export const sustainableFoodYield = (
  planet: FoodSource,
  alreadyHarvested = 0,
  unrestrictedDemand = 0,
): number => {
  const available = planet.deposits.food - unrestrictedDemand
  const minimum = planet.naturalFood?.minimum
  const growth = naturalFoodChange(planet) - alreadyHarvested - unrestrictedDemand
  // At an explicit maintenance threshold growth stops, so retain a surplus.
  const extractable = minimum === undefined ? available : Math.ceil(available - minimum) - 1
  return Math.max(0, Math.min(growth, extractable))
}
