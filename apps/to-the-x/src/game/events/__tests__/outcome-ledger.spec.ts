import {describe, expect, it} from 'vitest'
import {composeEvent} from '../../../experiments/event-composition/compose'
import {createEffectContext} from '../../../experiments/event-composition/create-effect-context'
import {createOutcomeLedger} from '../outcome-ledger'
import {EFFECT_CONTEXT} from '../../../experiments/event-composition/__tests__/effect-fixtures'

describe('createOutcomeLedger', () => {
  it('should distinguish completed rescue from information discovery and population gain', () => {
    const composed = composeEvent({
      deadline: 6,
      failure: false,
      minimumTurns: 2,
      partial: false,
      place: 'icy',
      preset: 'rescue',
      rate: 10,
      seed: 3966195708,
      task: 'rescue',
      trigger: 'exploration',
      workload: 30,
    })
    if (!composed.ok) {
      throw new Error('Invalid fixture')
    }
    const ledger = createOutcomeLedger(createEffectContext(composed.event), [
      {effects: [{delta: 1, kind: 'quantity', target: 'resolution:rescue'}], kind: 'success'},
    ])
    expect(ledger[0]).toMatchObject({
      changes: [{after: 1, before: 0, operation: 'resolve', targetKind: 'resolution'}],
      informationOnly: false,
      revealedFacts: [],
    })
    expect(ledger[0].unchangedKinds).toContain('population')
  })
  it('should describe knowledge changes without authorizing physical repair or resource gains', () => {
    const result = createOutcomeLedger(EFFECT_CONTEXT, [
      {
        effects: [
          {kind: 'information', target: 'information:new', value: '설정 충돌의 원인을 확인했다.'},
        ],
        kind: 'success',
      },
    ])
    expect(result[0]).toMatchObject({
      changes: [{after: '설정 충돌의 원인을 확인했다.', before: null, operation: 'discover'}],
      informationOnly: true,
      kind: 'success',
    })
    expect(result[0].unchangedKinds).toContain('stock')
    expect(result[0].revealedFacts).toEqual(['설정 충돌의 원인을 확인했다.'])
    expect(result[0].unchangedKinds).toContain('ship')
    expect(
      EFFECT_CONTEXT.world.information.find((entry) => entry.id === 'information:new')?.value,
    ).toBeNull()
  })
  it('should distinguish incident resource losses from work costs and actual deletion from uncertainty', () => {
    const result = createOutcomeLedger(EFFECT_CONTEXT, [
      {
        effects: [
          {delta: -5, kind: 'quantity', target: 'stock:consumables'},
          {kind: 'information', target: 'information:known', value: null},
        ],
        kind: 'failure',
      },
    ])
    expect(result[0].informationOnly).toBe(false)
    expect(result[0].revealedFacts).toEqual([])
    expect(result[0].changes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          after: 75,
          before: 80,
          operation: 'incident-loss',
          target: 'stock:consumables',
        }),
        expect.objectContaining({after: null, operation: 'erase', target: 'information:known'}),
      ]),
    )
  })
  it('should describe no-change failures and reject unvalidated plans before narration', () => {
    expect(
      createOutcomeLedger(EFFECT_CONTEXT, [{effects: [], kind: 'failure'}])[0].changes,
    ).toEqual([])
    expect(() =>
      createOutcomeLedger(EFFECT_CONTEXT, [
        {effects: [{delta: -5000, kind: 'quantity', target: 'stock:food'}], kind: 'success'},
      ]),
    ).toThrow()
  })
  it('should keep successful discoveries out of the failure knowledge list', () => {
    const ledger = createOutcomeLedger(EFFECT_CONTEXT, [
      {
        effects: [
          {kind: 'information', target: 'information:new', value: '제어기의 목표가 충돌한다.'},
        ],
        kind: 'success',
      },
      {effects: [{delta: -5, kind: 'quantity', target: 'stock:consumables'}], kind: 'failure'},
    ])
    expect(ledger[0].revealedFacts).toEqual(['제어기의 목표가 충돌한다.'])
    expect(ledger[1].revealedFacts).toEqual([])
  })
})
