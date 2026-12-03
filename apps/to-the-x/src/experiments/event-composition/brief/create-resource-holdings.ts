import type {EffectLocation, EffectQuantity} from '../../../game/events/effect-contract'
import type {ResourceHolding} from './types'

export const createResourceHoldings = (
  quantities: readonly EffectQuantity[],
  locations: readonly EffectLocation[],
): readonly ResourceHolding[] => {
  const holders = new Map(locations.map((location) => [location.id, location]))
  return quantities.map((quantity) => {
    const location = holders.get(quantity.location)
    return {
      holder: {
        id: quantity.location,
        name: location?.name ?? quantity.location,
        owner: location?.owner ?? 'unknown',
      },
      kind: quantity.kind,
      maximum: quantity.maximum,
      resource: quantity.resource,
      target: quantity.id,
      value: quantity.value,
    }
  })
}
