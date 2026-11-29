import {naturalFoodChange} from './natural-food-change'
import {BALANCE} from './balance'
import {type Craft, type Planet, RESOURCE_IDS} from './types'
import {type Conversion, CONVERSIONS} from './core/resources'
import {type ProductionFlow, resolveProduction} from './core/resolve-production'
import {SOURCE_NODES} from './apply-production'

/** Extraction limited by energy, deposits, sustainable yield and remaining hold space. */
export const harvestFlow = (craft: Craft, planet: Planet): ProductionFlow | null => {
  const resource = craft.job
  if (resource === null || resource === 'survey') {
    return null
  }
  const conversion: Conversion =
    CONVERSIONS[
      resource === 'metal'
        ? 'portable-metal'
        : resource === 'food'
          ? 'portable-food'
          : 'portable-energy-source'
    ]
  const energy = conversion.inputs.energy ?? BALANCE.energyPerResource
  const capacity = Math.floor(Math.min(craft.allocation, craft.energy) / energy)
  const sustainable =
    resource === 'food' && craft.sustainable ? Math.max(0, naturalFoodChange(planet)) : capacity
  const room = Math.max(
    0,
    BALANCE.vesselHold - RESOURCE_IDS.reduce((sum, id) => sum + craft.hold[id], 0),
  )
  const work = Math.max(0, Math.min(capacity, sustainable, planet.deposits[resource], room))
  return resolveProduction(
    {energy: craft.energy, [SOURCE_NODES[resource]]: planet.deposits[resource]},
    [{conversion, id: craft.id, work}],
  ).flows[0]
}
export const harvestAmount = (craft: Craft, planet: Planet): number => {
  const flow = harvestFlow(craft, planet)
  return craft.job === null || craft.job === 'survey' ? 0 : (flow?.produced[craft.job] ?? 0)
}
