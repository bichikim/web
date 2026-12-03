import {z} from 'zod'
import {explorationSchema} from './exploration-contract'

/** Converts retired resource references in saved plans and stories before validating them. */
const restoreEnergySource = (value: unknown): unknown => {
  if (Array.isArray(value)) {
    return value.map(restoreEnergySource)
  }
  if (value === null || typeof value !== 'object') {
    return value
  }
  const entry = Object.fromEntries(
    Object.entries(value).map(([key, child]) => [key, restoreEnergySource(child)]),
  )
  if (entry.id === 'stock:fuel') {
    entry.id = 'stock:energy-source'
  }
  if (entry.target === 'stock:fuel') {
    entry.target = 'stock:energy-source'
  }
  if (entry.resource === 'fuel') {
    entry.resource = 'energy-source'
    entry.name = '에너지원'
  }
  return entry
}

export const savedExploration = z.preprocess(restoreEnergySource, explorationSchema)
