import {describe, expect, it} from 'vitest'
import {validateDraft} from '../validate-draft'
import {randomDraft} from '../random-draft'
import {MAX_QUANTITY, MAX_SEED} from '../limits'

describe('validateDraft', () => {
  it.each([null, [], 42, 'event', undefined])(
    'should reject malformed input %s without throwing',
    (input) => {
      expect(validateDraft(input)).toMatchObject({fields: [], issues: ['input'], ok: false})
    },
  )
  it.each([
    {failure: 'false'},
    {partial: 1},
    {trigger: 'arrival'},
    {place: 'transit'},
    {seed: MAX_SEED + 1},
    {rate: 0},
    {workload: MAX_QUANTITY + 1},
    {minimumTurns: -1},
    {deadline: 0},
    {deadline: 1.5},
    {rate: Infinity},
  ])('should reject incorrect field values %j', (changes) => {
    const result = validateDraft({...randomDraft(731), ...changes})
    expect(result).toMatchObject({fields: Object.keys(changes), issues: ['input'], ok: false})
  })
  it('should report every invalid field and reject unknown keys', () => {
    expect(validateDraft({...randomDraft(731), rate: 0, workload: NaN})).toMatchObject({
      fields: expect.arrayContaining(['rate', 'workload']),
      issues: ['input'],
      ok: false,
    })
    expect(validateDraft({...randomDraft(731), unknown: true})).toMatchObject({
      issues: ['input'],
      ok: false,
    })
  })
  it('should identify both incompatible choices and an impossible deadline', () => {
    expect(
      validateDraft({
        ...randomDraft(731),
        deadline: 1,
        minimumTurns: 3,
        place: 'gas-giant',
        rate: 20,
        task: 'rescue',
        workload: 40,
      }),
    ).toMatchObject({
      fields: expect.arrayContaining([
        'place',
        'task',
        'deadline',
        'minimumTurns',
        'workload',
        'rate',
      ]),
      issues: ['compatibility', 'deadline'],
      ok: false,
    })
  })
  it('should accept completion on the deadline and unlimited duration with optional outcomes', () => {
    const draft = {...randomDraft(731), deadline: 3, minimumTurns: 3, rate: 20, workload: 40}
    expect(validateDraft(draft)).toEqual({draft, ok: true})
    expect(validateDraft({...draft, deadline: null, failure: false, partial: false}).ok).toBe(true)
  })
})
