import type {ResourceAmounts} from './core/resources'
import {type Planet, RESOURCE_IDS, SOURCE_IDS} from './types'

export const SOURCE_NODES = {
  'energy-source': 'energy-source',
  food: 'food-source',
  metal: 'metal-ore',
} as const
/** Recovered raw inventory is used before disturbing a natural deposit. */
export const applyProduction = (
  planet: Planet,
  consumed: ResourceAmounts,
  produced: ResourceAmounts,
): Planet => {
  const sources = {...planet.sources}
  const deposits = {...planet.deposits}
  const warehouse = {...planet.warehouse}
  for (const id of SOURCE_IDS) {
    const amount = consumed[SOURCE_NODES[id]] ?? 0
    const recovered = Math.min(sources[id], amount)
    sources[id] = Math.max(0, sources[id] - recovered) + (produced[SOURCE_NODES[id]] ?? 0)
    if (id === 'energy-source') {
      warehouse[id] = Math.max(0, warehouse[id] - Math.max(0, amount - recovered - deposits[id]))
    }
    deposits[id] = Math.max(0, deposits[id] - (amount - recovered))
  }
  for (const id of RESOURCE_IDS.filter((id) => id !== 'energy-source')) {
    warehouse[id] = Math.max(0, warehouse[id] - (consumed[id] ?? 0) + (produced[id] ?? 0))
  }
  return {...planet, deposits, sources, warehouse}
}
