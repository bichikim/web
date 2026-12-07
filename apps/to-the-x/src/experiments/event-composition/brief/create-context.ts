import type {EffectContext, EffectQuantity} from '../../../game/events/effect-contract'
import {expandContextScore} from '../../../game/events/context-score'
import type {EventBrief, EventSetup} from './types'

export const createContext = (event: EventBrief, setup: EventSetup): EffectContext => {
  const MAXIMUM_STOCK = 500
  const INITIAL_STOCK = 80
  const MAXIMUM_RESEARCH = 200
  const INITIAL_POPULATION = 20
  const INITIAL_RESEARCH = 20
  const quantities: readonly EffectQuantity[] = [
    ...(['energy', 'metal', 'alloy', 'food', 'consumables'] as const).map((resource) => ({
      id: `stock:${resource}`,
      kind: 'stock' as const,
      location: 'mothership',
      maximum: MAXIMUM_STOCK,
      name: {
        alloy: '합금',
        consumables: '소모품',
        energy: '에너지',
        food: '식량',
        metal: '금속',
      }[resource],
      resource,
      unitValue: 1,
      value:
        resource === 'energy' || resource === 'food'
          ? Math.round(
              expandContextScore(event.player.current[resource], {
                maximum: MAXIMUM_STOCK,
                minimum: 0,
              }),
            )
          : INITIAL_STOCK,
    })),
    {
      id: 'population',
      kind: 'population',
      location: 'mothership',
      maximum: MAXIMUM_STOCK,
      name: '인구',
      resource: 'population',
      unitValue: 1,
      value: INITIAL_POPULATION,
    },
    {
      id: 'research',
      kind: 'research',
      location: 'mothership',
      maximum: MAXIMUM_RESEARCH,
      name: '연구',
      resource: null,
      unitValue: 1,
      value: INITIAL_RESEARCH,
    },
    {
      id: `resolution:${event.task.id}`,
      kind: 'resolution',
      location: 'location',
      maximum: 1,
      name: event.task.name,
      resource: null,
      unitValue: 1,
      value: 0,
    },
  ]
  return {
    limits: {
      failure: {gain: 0, loss: setup.maximumLoss},
      partial: {gain: setup.maximumGain + 1, loss: setup.maximumLoss},
      success: {gain: setup.maximumGain + 1, loss: 0},
    },
    world: {
      applied: [],
      information: [],
      locations: [
        {
          id: 'mothership',
          kind: 'mothership',
          name: event.place.id === 'mothership' ? event.locationName : '모함',
          owner: 'player',
        },
        {
          id: 'location',
          kind: event.place.id === 'mothership' ? 'mothership' : 'celestial',
          name: event.locationName,
          owner: event.place.id === 'mothership' ? 'player' : 'unknown',
        },
      ],
      quantities: [...quantities],
    },
  }
}
