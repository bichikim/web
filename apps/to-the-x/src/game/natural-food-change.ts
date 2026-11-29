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
