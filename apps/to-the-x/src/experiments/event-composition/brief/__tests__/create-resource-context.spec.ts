import {describe, expect, it} from 'vitest'
import {effectContextSchema} from '../../../../game/events/effect-contract'
import {createOutcomeLedger} from '../../../../game/events/outcome-ledger'
import {composeBrief} from '../compose-brief'
import {createResourceContext} from '../create-resource-context'
import {randomSetup} from '../random-setup'

const setup = {
  ...randomSetup(731),
  choiceCount: 2,
  outcomeEdits: [
    {choiceId: 'resolve-1', gain: {amount: 1, target: 'population'}, kind: 'success', loss: null},
    {choiceId: 'resolve-1', gain: null, kind: 'failure', loss: {amount: 1, target: 'population'}},
  ],
  partial: false,
}
const composition = composeBrief(setup)
if (!composition.ok) {
  throw new Error('Expected population fixture')
}
const {context, narration} = composition

describe('createResourceContext', () => {
  it('should keep old saved locations readable without guessing affiliation from the name', () => {
    const legacy = {
      ...context,
      world: {
        ...context.world,
        locations: context.world.locations.map((location) => ({
          id: location.id,
          kind: location.kind,
          name: location.name,
        })),
      },
    }
    expect(effectContextSchema.safeParse(legacy).success).toBe(true)
    const resources = createResourceContext(legacy, narration.outcomes)
    expect(resources.holdings[0].holder).toEqual({id: 'mothership', name: '모함', owner: 'unknown'})
    expect(
      resources.population?.outcomes.every((impact) => impact.holder.owner === 'unknown'),
    ).toBe(true)
  })
  it('should preserve explicit external ownership even when population uses the same resource identifier', () => {
    const local = {
      ...context,
      world: {
        ...context.world,
        locations: [
          ...context.world.locations,
          {
            id: 'settlement',
            kind: 'celestial' as const,
            name: '현지 거점',
            owner: 'external' as const,
          },
        ],
        quantities: context.world.quantities.map((quantity) =>
          quantity.id === 'population' ? {...quantity, location: 'settlement'} : quantity,
        ),
      },
    }
    const outcomes = narration.outcomes.map((outcome) => ({
      ...outcome,
      changes: createOutcomeLedger(local, [{effects: [...outcome.effects], kind: outcome.kind}])[0]
        .changes,
    }))
    const resources = createResourceContext(local, outcomes)
    expect(resources.population?.outcomes[1]).toMatchObject({
      after: 19,
      before: 20,
      delta: -1,
      holder: {id: 'settlement', name: '현지 거점', owner: 'external'},
    })
    expect(resources.population?.outcomes.some((impact) => impact.holder.owner === 'player')).toBe(
      false,
    )
  })
  it('should avoid adding population roles to an event without population changes', () => {
    const result = composeBrief({
      ...randomSetup(731),
      choiceCount: 2,
      failure: false,
      outcomeEdits: [
        {
          choiceId: 'resolve-1',
          gain: {amount: 1, target: 'stock:metal'},
          kind: 'success',
          loss: null,
        },
      ],
    })
    if (!result.ok) {
      throw new Error('Expected material event')
    }
    expect(result.narration.resourceContext.population).toBeNull()
    expect(result.narration.resourceContext.holdings).toHaveLength(1)
    expect(result.narration.resourceContext.holdings[0].target).toBe('stock:metal')
  })
})
