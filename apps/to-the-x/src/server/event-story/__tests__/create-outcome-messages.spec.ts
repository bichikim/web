/** @vitest-environment node */
import {describe, expect, it} from 'vitest'
import {composeEvent} from '../../../experiments/event-composition/compose'
import {createEffectContext} from '../../../experiments/event-composition/create-effect-context'
import {randomDraft} from '../../../experiments/event-composition/random-draft'
import {createOutcomeLedger} from '../../../game/events/outcome-ledger'
import {createOutcomeMessages} from '../create-outcome-messages'
import type {ChoiceEffects} from '../types'

const composition = composeEvent({
  ...randomDraft(91157),
  place: 'asteroids',
  preset: 'imbalance',
  task: 'repair',
  trigger: 'operation',
})
if (!composition.ok) {
  throw new Error('Invalid fixture')
}
const context = createEffectContext(composition.event)
const situation = {
  choices: [
    {id: 'resolve-1' as const, text: '기준을 유지한다.'},
    {id: 'resolve-2' as const, text: '기준을 바꾼다.'},
    {id: 'ignore' as const, text: '무시한다.'},
  ],
  story: '움직임이 멎었다는 관측이 있었다.',
  title: '순환',
}
const effects: readonly ChoiceEffects[] = [
  {
    choiceId: 'resolve-1',
    effects: [
      {delta: 1, kind: 'quantity', target: 'resolution:repair'},
      {kind: 'information', target: 'information:new', value: '회수 기준에 주기가 누락됐다.'},
    ],
    flow: {
      action: situation.choices[0].text,
      attempt: '선택한 기준을 유지하며 조정 작업을 수행했다.',
      change: '선택한 기준에 맞춰 조정했다.',
      impacts: [{cause: '조정 후의 관측으로 사실을 확인했다.', target: 'information:new'}],
    },
    kind: 'success',
  },
]

describe('createOutcomeMessages', () => {
  it('should forward an incident separately from ordinary costs with the actual loss once', () => {
    const failure: ChoiceEffects = {
      choiceId: 'resolve-1',
      effects: [{delta: -1, kind: 'quantity', target: 'stock:consumables'}],
      flow: {
        action: situation.choices[0].text,
        attempt: '선택한 기준으로 연결부를 점검했다.',
        change: '상충하는 제어로 연결부가 갑자기 움직였다.',
        impacts: [
          {
            cause: '  연결부에 물린 정비 부품이 깨졌다.  ',
            incident: '  제어 충돌로 연결부가 갑자기 움직였다.  ',
            target: 'stock:consumables',
          },
        ],
      },
      kind: 'failure',
    }
    const input = JSON.parse(
      createOutcomeMessages(composition, situation, context, [failure])[1].content,
    )
    expect(input.accounting).toEqual({
      gains: 'additional-benefits',
      losses: 'additional-incidents',
      routineCosts: 'outside-outcome-effects',
    })
    expect(input.outcomes).toEqual([failure])
    expect(input.ledger[0].changes).toHaveLength(1)
    expect(input.ledger[0].changes[0]).toMatchObject({
      after: 79,
      before: 80,
      operation: 'incident-loss',
      target: 'stock:consumables',
    })
  })

  it('should forward a failed attempt with its unchanged decision and no invented result effects', () => {
    const failure: ChoiceEffects = {
      choiceId: 'resolve-1',
      effects: [],
      flow: {
        action: situation.choices[0].text,
        attempt: '  기준을 유지하며 조정 장치를 작동했다.  ',
        change: '장치가 반응하지 않아 복구를 마치지 못했다.',
        impacts: [],
      },
      kind: 'failure',
    }
    const input = JSON.parse(
      createOutcomeMessages(composition, situation, context, [failure])[1].content,
    )
    expect(input.outcomes).toEqual([failure])
    expect(input.situation.choices).toEqual([situation.choices[0]])
    expect(input.completion).toEqual(composition.event.task.completion)
    expect(input.ledger[0].changes).toEqual([])
  })

  it('should send resolution identity and state without copying the task display label into narrative input', () => {
    const input = JSON.parse(
      createOutcomeMessages(composition, situation, context, effects)[1].content,
    )
    expect(input.task).toBe('repair')
    expect(input.completion).toEqual(composition.event.task.completion)
    expect(input.ledger[0].informationOnly).toBe(false)
    expect(
      input.context.world.quantities.find(
        (quantity: {id: string}) => quantity.id === 'resolution:repair',
      ),
    ).toEqual({
      id: 'resolution:repair',
      kind: 'resolution',
      location: 'location',
      maximum: 1,
      resource: null,
      unitValue: 1,
      value: 0,
    })
    expect(input.ledger[0].changes[0]).toEqual({
      after: 1,
      before: 0,
      location: composition.event.locationName,
      operation: 'resolve',
      target: 'resolution:repair',
      targetKind: 'resolution',
    })
  })

  it('should preserve concrete names, effects and information without changing engine inputs', () => {
    const original = structuredClone({context, effects, situation})
    const messages = createOutcomeMessages(composition, situation, context, effects)
    const reference = messages[0].content.match(
      /<style_reference>\n([\s\S]+?)\n<\/style_reference>/u,
    )
    expect(reference).not.toBeNull()
    expect(messages[1].content).not.toContain(reference?.[1])
    const input = JSON.parse(messages[1].content)
    expect(
      input.context.world.quantities.filter(
        (quantity: {kind: string}) => quantity.kind !== 'resolution',
      ),
    ).toEqual(context.world.quantities.filter((quantity) => quantity.kind !== 'resolution'))
    expect(input.context.world.information).toEqual(context.world.information)
    expect(input.context.world.locations).toEqual(context.world.locations)
    expect(input.ledger[0].changes[1]).toEqual(createOutcomeLedger(context, effects)[0].changes[1])
    expect(input.ledger[0].revealedFacts).toEqual(['회수 기준에 주기가 누락됐다.'])
    expect(input.outcomes).toEqual(effects)
    expect(input.outcomes[0].flow).toEqual(effects[0].flow)
    expect(input.frames).toEqual(
      composition.narration.choiceRules.frames.filter((frame) => frame.id === 'resolve-1'),
    )
    expect(input.situation).toEqual({choices: [situation.choices[0]], title: situation.title})
    expect(input.question).toBeUndefined()
    expect(input.situation.story).toBeUndefined()
    expect(input.place).toBe(composition.event.place.id)
    expect(input.workingRecords).toEqual(composition.narration.facts)
    expect(JSON.stringify(input)).not.toContain(situation.story)
    expect({context, effects, situation}).toEqual(original)
  })
})
