import {type ResourceNode, RESOURCES} from '../../game/core/resources'
import type {EffectContext, EffectQuantity} from '../../game/events/effect-contract'
import type {ComposedEvent, TaskId} from './types'
import {expandContextScore} from '../../game/events/context-score'

const STOCKS = ['metal', 'alloy', 'food', 'energy', 'consumables'] as const
const SOURCES = ['metal-ore', 'food-source', 'energy-source'] as const
const PEOPLE = ['population', 'crew', 'worker', 'researcher'] as const
const INITIAL_STOCK = 80
const INITIAL_SOURCE = 200
const INITIAL_PEOPLE = 20
const STAFF_ROLE: Readonly<Record<TaskId, ResourceNode>> = {
  analysis: 'researcher',
  containment: 'crew',
  negotiation: 'crew',
  repair: 'worker',
  rescue: 'crew',
  research: 'researcher',
  transport: 'crew',
}
const MAXIMUM_STOCK = 500
const MAXIMUM_SOURCE = 1000
const stockAmount = (score: number) =>
  Math.round(expandContextScore(score, {maximum: MAXIMUM_STOCK, minimum: 0}))
const PEOPLE_VALUE = 2
const BUILDING_VALUE = 10
const INFORMATION_VALUE = 5
const TURN_VALUE = 5
const MINIMUM_BUDGET = 20
const MAXIMUM_BUDGET = 60
const quantityTarget = (
  resource: ResourceNode,
  kind: EffectQuantity['kind'],
  value: number,
  maximum: number,
): EffectQuantity => ({
  id: `${kind}:${resource}`,
  kind,
  location: kind === 'source' ? 'location' : 'mothership',
  maximum,
  name: RESOURCES[resource].name,
  resource,
  unitValue: kind === 'population' ? PEOPLE_VALUE : 1,
  value,
})
export const createEffectContext = (event: ComposedEvent): EffectContext => {
  const budget = Math.min(
    MAXIMUM_BUDGET,
    Math.max(MINIMUM_BUDGET, event.estimatedTurns * TURN_VALUE),
  )
  const celestial = event.place.id !== 'mothership'
  return {
    limits: {
      failure: {gain: 0, loss: budget},
      partial: {gain: budget, loss: budget},
      success: {gain: budget, loss: 0},
    },
    world: {
      applied: [],
      information: [
        {
          id: 'information:known',
          location: celestial ? 'location' : 'mothership',
          ...(event.preset.informationRisk === undefined
            ? {}
            : {lossRisk: event.preset.informationRisk}),
          name: '정보',
          unitValue: INFORMATION_VALUE,
          value: event.preset.publicFact,
        },
        {
          id: 'information:new',
          location: celestial ? 'location' : 'mothership',
          name: '정보',
          unitValue: INFORMATION_VALUE,
          value: null,
        },
      ],
      locations: [
        {
          id: 'mothership',
          kind: 'mothership',
          name: event.place.id === 'mothership' ? event.locationName : '모함',
        },
        ...(celestial
          ? [{id: 'location', kind: 'celestial' as const, name: event.locationName}]
          : []),
      ],
      quantities: [
        ...(event.task.completion.kind === 'execution'
          ? [
              {
                id: `resolution:${event.task.id}`,
                kind: 'resolution' as const,
                location: celestial ? 'location' : 'mothership',
                maximum: 1,
                name: event.task.name,
                resource: null,
                unitValue: 1,
                value: 0,
              },
            ]
          : []),
        ...STOCKS.map((resource) =>
          quantityTarget(
            resource,
            'stock',
            resource === 'food'
              ? stockAmount(event.player.current.food)
              : resource === 'energy'
                ? stockAmount(event.player.current.energy)
                : INITIAL_STOCK,
            MAXIMUM_STOCK,
          ),
        ),
        ...PEOPLE.map((resource) =>
          quantityTarget(
            resource,
            'population',
            resource === STAFF_ROLE[event.task.id]
              ? stockAmount(event.player.current.personnel)
              : INITIAL_PEOPLE,
            MAXIMUM_STOCK,
          ),
        ),
        ...(celestial
          ? SOURCES.map((resource) =>
              quantityTarget(resource, 'source', INITIAL_SOURCE, MAXIMUM_SOURCE),
            )
          : []),
        {
          id: 'research',
          kind: 'research',
          location: 'mothership',
          maximum: 200,
          name: '연구',
          resource: null,
          unitValue: 1,
          value: 20,
        },
        {
          id: 'ship',
          kind: 'ship',
          location: 'mothership',
          maximum: 100,
          name: '모함',
          resource: null,
          unitValue: 1,
          value: 75,
        },
        ...(event.trigger.id === 'operation'
          ? [
              {
                id: 'building',
                kind: 'building' as const,
                location: celestial ? 'location' : 'mothership',
                maximum: 1,
                name: '연구 시설',
                resource: null,
                unitValue: BUILDING_VALUE,
                value: 1,
              },
            ]
          : []),
      ],
    },
  }
}
