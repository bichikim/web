import {resolveTurn} from './resolve-turn'
import {
  referenceResourceAnchor,
  resourceAccess,
  type ResourceAnchor,
  resourcePopulation,
  resourceStock,
} from './resource-access'
import {type GameState, RESOURCE_IDS, type ResourceId} from './types'

export type ResourceChanges = Readonly<Record<ResourceId | 'energy' | 'population', number>>
/** Next-turn stock differences from the projected state; the supplied game and reservations remain unchanged. */
export const resourceChanges = (
  planned: GameState,
  anchor: ResourceAnchor = referenceResourceAnchor(planned),
): ResourceChanges => {
  const current = resourceAccess(planned, anchor)
  const next = resourceAccess(resolveTurn({...planned, orders: []}).state, anchor)
  const resources = Object.fromEntries(
    RESOURCE_IDS.map((resource) => [
      resource,
      resourceStock(next, resource) - resourceStock(current, resource),
    ]),
  ) as Record<ResourceId, number>
  return {
    ...resources,
    energy: next.energy - current.energy,
    population: resourcePopulation(next) - resourcePopulation(current),
  }
}
