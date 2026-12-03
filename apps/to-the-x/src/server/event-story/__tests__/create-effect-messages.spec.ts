/** @vitest-environment node */
import {describe, expect, it} from 'vitest'
import {composeEvent} from '../../../experiments/event-composition/compose'
import {createEffectContext} from '../../../experiments/event-composition/create-effect-context'
import {randomDraft} from '../../../experiments/event-composition/random-draft'
import {createEffectMessages} from '../create-effect-messages'

const composition = composeEvent(randomDraft(9173))
if (!composition.ok) {
  throw new Error('Invalid fixture')
}
const context = createEffectContext(composition.event)

describe('createEffectMessages', () => {
  it('should use engine facts and choices without promoting generated prose into effect evidence', () => {
    const situation = {
      choices: [
        {id: 'resolve-1' as const, text: '현재 기준을 유지한다.'},
        {id: 'resolve-2' as const, text: '현재 기준을 바꾼다.'},
        {id: 'ignore' as const, text: '개입하지 않는다.'},
      ],
      story: '움직임이 멎었다는 관측이 있었다.',
      title: '관측',
    }
    const original = structuredClone(situation)
    const messages = createEffectMessages(composition, situation, context)
    expect(messages[0].content).not.toContain('<style_reference>')
    const input = JSON.parse(messages[1].content)
    expect(input.accounting).toEqual({
      gains: 'additional-benefits',
      losses: 'additional-incidents',
      routineCosts: 'outside-outcome-effects',
    })
    expect(input.situation).toEqual({choices: situation.choices, title: situation.title})
    expect(input.workingRecords).toEqual(composition.narration.facts)
    expect(input.hiddenFact).toBe(composition.event.hiddenFact)
    expect(input.context).toEqual(context)
    expect(input.frames).toEqual(composition.narration.choiceRules.frames)
    expect(messages[1].content).not.toContain(situation.story)
    expect(situation).toEqual(original)
  })
})
