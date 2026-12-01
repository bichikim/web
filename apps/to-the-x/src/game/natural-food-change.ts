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
  const surplus = planet.deposits.food - (planet.naturalFood?.minimum ?? 0) - unrestrictedDemand
  const growth = naturalFoodChange(planet) - alreadyHarvested - unrestrictedDemand
  // At the exact threshold growth stops, so leave some of the surplus intact.
  return Math.max(0, Math.min(growth, Math.ceil(surplus) - 1))
}
