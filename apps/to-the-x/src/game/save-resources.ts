import {z} from 'zod'

const count = z.number().finite().nonnegative()
const sources = z.object({'energy-source': count, food: count, metal: count, rare: count})
const resources = sources.extend({alloy: count, consumables: count})
const legacySources = sources.extend({'energy-source': count.optional(), fuel: count.optional()})
export const savedSources = legacySources.transform(
  ({fuel, 'energy-source': source, ...stock}) => ({
    ...stock,
    'energy-source': source ?? fuel ?? 0,
  }),
)
export const savedResources = legacySources
  .extend({alloy: count.default(0), consumables: count.default(0), water: count.optional()})
  .transform(({fuel, 'energy-source': source, water, ...stock}) => ({
    ...stock,
    'energy-source': source ?? fuel ?? 0,
    food: stock.food + (water ?? 0),
  }))
  .pipe(resources)
