import {populationChangeAfterEffects} from './status-effects'
import {BALANCE} from './balance'
import {SETTINGS} from './settings/current'
import {colonyOutput} from './facilities'
import {naturalFoodChange} from './natural-food-change'
import type {Planet} from './types'
import {applyProduction} from './apply-production'
import {recoverConsumption} from './core/recover-consumption'
import {naturalChange} from './core/natural-change'
export interface BaseAdvance {
  readonly planet: Planet
  readonly supported: boolean
  readonly research: number
}
/** One economic turn, shared by actual play and isolated supply forecasts. */
export const advanceBase = (
  planet: Planet,
  birthPolicy: 'maintain' | 'grow' = 'maintain',
  harvestedFood = 0,
  consumablesMultiplier = 1,
): BaseAdvance => {
  const output = colonyOutput(planet, harvestedFood)
  const produced = planet.colony
    ? applyProduction(planet, output.consumed, {
        ...output.produced,
        consumables: (output.produced.consumables ?? 0) * consumablesMultiplier,
      })
    : planet
  const supported =
    !planet.colony ||
    (output.lifeSupported &&
      planet.population >= output.minimum &&
      produced.warehouse.food >= output.demand)
  const consumed = planet.colony ? Math.min(produced.warehouse.food, output.demand) : 0
  const recovered = recoverConsumption({food: consumed}, output.recovery)
  const stock = produced.deposits.food
  const capacity = planet.naturalFood?.capacity ?? Math.max(BALANCE.naturalFoodCapacity, stock)
  const population = supported
    ? Math.min(
        Math.max(planet.population, planet.space * BALANCE.populationPerSpace),
        planet.population +
          naturalChange({
            amount: planet.population,
            decay: BALANCE.populationDecay,
            growth: birthPolicy === 'grow' ? SETTINGS.operations.populationGrowth : 0,
            minimum: output.minimum,
          }),
      )
    : Math.max(0, planet.population - BALANCE.populationDecay)
  return {
    planet: {
      ...produced,
      deposits: {
        ...produced.deposits,
        food: Math.max(0, Math.min(capacity, stock + naturalFoodChange(produced))),
      },
      population:
        planet.population + populationChangeAfterEffects(population - planet.population, planet),
      sources: {...produced.sources, food: produced.sources.food + (recovered['food-source'] ?? 0)},
      warehouse: {
        ...produced.warehouse,
        food: Math.max(0, produced.warehouse.food - consumed),
      },
    },
    research: planet.colony ? output.research : 0,
    supported,
  }
}
