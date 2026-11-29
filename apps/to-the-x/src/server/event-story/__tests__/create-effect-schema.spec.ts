/** @vitest-environment node */
import {describe, expect, it} from 'vitest'
import {composeEvent} from '../../../experiments/event-composition/compose'
import {createEffectContext} from '../../../experiments/event-composition/create-effect-context'
import {randomDraft} from '../../../experiments/event-composition/random-draft'
import {createEffectSchema} from '../create-effect-schema'
import type {SituationStory} from '../../../experiments/event-composition/story-contract'
import {effectContextSchema} from '../../../game/events/effect-contract'

const composition = composeEvent({...randomDraft(9173), failure: true, partial: true})
if (!composition.ok) {
  throw new Error('Invalid fixture')
}
const context = createEffectContext(composition.event)
const choices: SituationStory['choices'] = [
  {id: 'resolve-1', text: '현재 기준을 유지한다.'},
  {id: 'resolve-2', text: '현재 기준을 바꾼다.'},
  {id: 'ignore', text: '개입하지 않는다.'},
]
const fact = composition.event.hiddenFact
const selection = (target: string) => ({
  outcomes: Object.fromEntries(
    ['resolve-1', 'resolve-2'].map((id) => [
      id,
      {
        partial: {
          flow: {
            attempt: '선택한 기준을 적용해 관측을 비교했다.',
            change: '관측을 비교하는 동안 상황이 달라졌다.',
          },
          gain: {
            cause: '자료를 비교해 새 사실을 발견했다.',
            kind: 'information',
            target,
            value: fact,
          },
          loss: {
            cause: '회수 중 기록 매체가 훼손됐다.',
            incident: '회수 작업 중 기록 매체를 고정하던 연결이 풀렸다.',
            kind: 'information',
            target: 'information:known',
            value: null,
          },
        },
      },
    ]),
  ),
})

describe('createEffectSchema', () => {
  it.each([undefined, ''])(
    'should reject an additional loss without a concrete incident: %j',
    (incident) => {
      const schema = createEffectSchema(context, ['failure'], choices, [fact])
      const failure = {
        flow: {attempt: '선택한 기준으로 점검했다.', change: '서로 다른 제어가 충돌했다.'},
        gain: null,
        loss: {
          cause: '충돌로 정비 부품이 파손돼 소모품을 잃었다.',
          delta: -1,
          ...(incident === undefined ? {} : {incident}),
          kind: 'quantity',
          target: 'stock:consumables',
        },
      }
      expect(
        schema.safeParse({outcomes: {'resolve-1': {failure}, 'resolve-2': {failure}}}).success,
      ).toBe(false)
    },
  )

  it('should preserve an incident loss and reject a separate routine-cost proposal', () => {
    const schema = createEffectSchema(context, ['failure'], choices, [fact])
    const failure = {
      flow: {attempt: '선택한 기준으로 점검했다.', change: '서로 다른 제어가 충돌했다.'},
      gain: null,
      loss: {
        cause: '정비 부품이 파손돼 소모품을 잃었다.',
        delta: -1,
        incident: '제어가 충돌해 정비 중인 연결이 갑자기 움직였다.',
        kind: 'quantity',
        target: 'stock:consumables',
      },
    }
    const input = {outcomes: {'resolve-1': {failure}, 'resolve-2': {failure}}}
    expect(schema.parse(input)).toEqual(input)
    expect(
      schema.safeParse({
        outcomes: {
          ...input.outcomes,
          'resolve-1': {failure: {...failure, routineCosts: [failure.loss]}},
        },
      }).success,
    ).toBe(false)
  })

  it('should require a concrete attempt even when failure has no additional loss', () => {
    const schema = createEffectSchema(context, ['failure'], choices, [fact])
    const failure = {
      flow: {
        attempt: '선택한 기준을 유지하며 기록을 대조했다.',
        change: '기록이 맞물리지 않아 과제를 해결할 근거를 얻지 못했다.',
      },
      gain: null,
      loss: null,
    }
    const input = {outcomes: {'resolve-1': {failure}, 'resolve-2': {failure}}}
    expect(schema.parse(input)).toEqual(input)
    expect(
      schema.safeParse({
        outcomes: {
          ...input.outcomes,
          'resolve-1': {failure: {...failure, flow: {change: failure.flow.change}}},
        },
      }).success,
    ).toBe(false)
  })

  it('should reject discovering a fact into an occupied record that is also erased', () => {
    const schema = createEffectSchema(context, ['partial'], choices, [fact])
    expect(schema.safeParse(selection('information:known')).success).toBe(false)
  })

  it('should reject deleting retained knowledge without a registered loss exposure', () => {
    const schema = createEffectSchema(context, ['partial'], choices, [fact])
    expect(schema.safeParse(selection('information:new')).success).toBe(false)
  })

  it('should allow a new discovery and a separate record loss with registered exposure', () => {
    const exposed = effectContextSchema.parse({
      ...context,
      world: {
        ...context.world,
        information: context.world.information.map((record) =>
          record.id === 'information:known'
            ? {...record, lossRisk: '회수 중인 기록 매체가 현장의 위험 구간에 노출된다.'}
            : record,
        ),
      },
    })
    const schema = createEffectSchema(exposed, ['partial'], choices, [fact])
    const input = selection('information:new')
    expect(schema.parse(input)).toEqual(input)
  })
})
