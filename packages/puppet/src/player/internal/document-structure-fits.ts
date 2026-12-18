import type {PoffoComplexityLimits} from '../poffo-file/types'
import {isRecord} from './parse-primitives'

export const documentStructureFits = (
  document: unknown,
  limits: NonNullable<PoffoComplexityLimits['structure']>,
): boolean => {
  let containersRemaining = limits.containers
  let entriesRemaining = limits.entries

  const fits = (value: unknown, depthRemaining: number): boolean => {
    if (!isRecord(value)) {
      return true
    }
    containersRemaining -= 1
    if (containersRemaining < 0 || depthRemaining <= 0) {
      return false
    }
    const childDepth = depthRemaining - 1
    if (Array.isArray(value)) {
      entriesRemaining -= value.length
      return entriesRemaining >= 0 && value.every((entry: unknown) => fits(entry, childDepth))
    }
    for (const key in value) {
      if (Object.hasOwn(value, key)) {
        entriesRemaining -= 1
        if (entriesRemaining < 0 || !fits(value[key], childDepth)) {
          return false
        }
      }
    }
    return true
  }

  return fits(document, limits.depth)
}
