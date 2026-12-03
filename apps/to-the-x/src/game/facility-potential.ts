import {BALANCE} from './balance'
import {developmentDemand} from './development-demand'
import {FACILITIES} from './catalog'
import {type Conversion, CONVERSIONS} from './core/resources'
import type {FacilityId, Planet} from './types'
/** Production work capacity at a configured facility level. */
export const facilityCapacity = (kind: FacilityId, level: number): number =>
  FACILITIES[kind].levels[level - 1] ?? 0

export const facilityConversion = (kind: FacilityId, planet?: Planet): Conversion | null => {
  const definition = FACILITIES[kind]
  if (definition.recipe === undefined) {
    return null
  }
  const recipe: Conversion = CONVERSIONS[definition.recipe]
  if (kind === 'farm' && planet?.upgrades.includes('cultivation')) {
    return {
      ...recipe,
      inputs: {
        ...recipe.inputs,
        'food-source': (recipe.inputs['food-source'] ?? 0) + BALANCE.upgradedFarmBonus,
      },
      outputs: {...recipe.outputs, food: (recipe.outputs.food ?? 0) + BALANCE.upgradedFarmBonus},
    }
  }
  return recipe
}
/** Each flow pays its operating inputs in proportion to the work actually performed. */
export const facilityOperation = (kind: FacilityId, level: number, planet?: Planet): Conversion => {
  const definition = FACILITIES[kind]
  const recipe = facilityConversion(kind, planet) ?? {
    facility: kind,
    inputs: {},
    outputs: {},
    turns: 1,
  }
  const demand = developmentDemand(level)
  const capacity = facilityCapacity(kind, level)
  return {
    ...recipe,
    inputs: {
      ...recipe.inputs,
      consumables:
        (recipe.inputs.consumables ?? 0) + (capacity > 0 ? demand.consumables / capacity : 0),
      energy: ((recipe.inputs.energy ?? 0) + definition.upkeep) * demand.energy,
    },
  }
}
/** Nominal level capacity; actual flow additionally applies staffing and input constraints. */
export const facilityPotential = (kind: FacilityId, level: number, planet?: Planet) => {
  const {effects} = FACILITIES[kind]
  const recipe = facilityOperation(kind, level, planet)
  const capacity = facilityCapacity(kind, level)
  return {
    consumables: (recipe.inputs.consumables ?? 0) * capacity,
    energy: (recipe.inputs.energy ?? 0) * capacity,
    food: (recipe?.outputs.food ?? 0) * capacity,
    generation: (recipe?.outputs.energy ?? 0) * capacity,
    range: (effects.range ?? 0) * capacity,
    research: (effects.research ?? 0) * capacity,
  }
}
