import {RESOURCES} from '../core/resources'
import type {EffectQuantity} from './effect-contract'

export const validEffectResource = (target: EffectQuantity): boolean => {
  const resource = target.resource === null ? null : RESOURCES[target.resource]
  if (resource !== null && !resource.enabled) {
    return false
  }
  switch (target.kind) {
    case 'source':
      return resource !== null && resource.stage === 'source' && resource.origin !== 'population'
    case 'stock':
      return resource !== null && resource.stage === 'processed' && resource.origin !== 'population'
    case 'population':
      return resource !== null && resource.origin === 'population'
    case 'resolution':
      return resource === null && target.maximum === 1 && (target.value === 0 || target.value === 1)
    case 'research':
    case 'building':
    case 'ship':
      return resource === null
    default: {
      const exhaustive: never = target.kind
      return exhaustive
    }
  }
}
