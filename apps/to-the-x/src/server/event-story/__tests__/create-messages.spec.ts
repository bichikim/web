import {describe, expect, it} from 'vitest'
import {composeEvent} from '../../../experiments/event-composition/compose'
import {randomDraft} from '../../../experiments/event-composition/random-draft'
import {createMessages} from '../create-messages'

describe('createMessages', () => {
  it('should authorize working records of provided observations without inventing document contents', () => {
    const composed = composeEvent({
      ...randomDraft(91157),
      place: 'asteroids',
      preset: 'imbalance',
      task: 'repair',
      trigger: 'operation',
    })
    if (!composed.ok) {
      throw new Error('Invalid fixture')
    }
    const original = structuredClone(composed.narration)
    const messages = createMessages(composed.narration)
    const reference = messages[0].content.match(
      /<style_reference>\n([\s\S]+?)\n<\/style_reference>/u,
    )
    expect(reference).not.toBeNull()
    const input = JSON.parse(messages[1].content)
    expect(messages[1].content).not.toContain(reference?.[1])
    expect(input.observationAccess).toEqual({
      content: 'provided-public-information',
      documents: 'explicit-evidence-required',
      operations: ['compare', 'working-record'],
    })
    expect(input.facts).toEqual(composed.narration.facts)
    expect(input.workingRecords).toEqual(composed.narration.facts)
    expect(input).not.toHaveProperty('hiddenFact')
    expect(composed.narration).toEqual(original)
  })
})
