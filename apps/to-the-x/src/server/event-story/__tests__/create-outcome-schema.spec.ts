import {describe, expect, it} from 'vitest'
import {z} from 'zod'
import {createOutcomeSchema} from '../create-outcome-schema'
import {storyChoices} from '../../../experiments/event-composition/__tests__/story-fixtures'

const text = {story: '결과 본문', title: '결과'}
const complete = {
  outcomes: {
    'resolve-1': {partial: text, success: text},
    'resolve-2': {partial: text, success: text},
  },
}
describe('createOutcomeSchema', () => {
  it('should require exactly the chosen actions and enabled outcomes in the provider format', () => {
    const schema = createOutcomeSchema(storyChoices(), ['success', 'partial'])
    expect(schema.safeParse(complete).success).toBe(true)
    expect(z.toJSONSchema(schema)).toMatchObject({
      properties: {
        outcomes: {
          additionalProperties: false,
          properties: {
            'resolve-1': {additionalProperties: false, required: ['success', 'partial']},
          },
          required: ['resolve-1', 'resolve-2'],
        },
      },
    })
    expect(
      schema.safeParse({outcomes: {'resolve-1': complete.outcomes['resolve-1']}}).success,
    ).toBe(false)
    expect(
      schema.safeParse({outcomes: {...complete.outcomes, 'resolve-2': {success: text}}}).success,
    ).toBe(false)
  })
  it('should reject disabled outcomes, unknown choices and ignore endings', () => {
    const schema = createOutcomeSchema(storyChoices(), ['success', 'partial'])
    for (const extra of ['ignore', 'resolve-3']) {
      expect(
        schema.safeParse({
          outcomes: {...complete.outcomes, [extra]: complete.outcomes['resolve-1']},
        }).success,
      ).toBe(false)
    }
    expect(
      schema.safeParse({
        outcomes: {
          ...complete.outcomes,
          'resolve-1': {...complete.outcomes['resolve-1'], failure: text},
        },
      }).success,
    ).toBe(false)
  })
  it('should permit success-only branches for all four action choices', () => {
    const choices = [
      ...storyChoices().slice(0, 2),
      {id: 'resolve-3', text: '세 번째'},
      {id: 'resolve-4', text: '네 번째'},
      {id: 'ignore', text: '무시'},
    ] as const
    const schema = createOutcomeSchema(choices, ['success'])
    const outcomes = Object.fromEntries(
      choices
        .filter((choice) => choice.id !== 'ignore')
        .map((choice) => [choice.id, {success: text}]),
    )
    expect(schema.safeParse({outcomes}).success).toBe(true)
  })
})
