import {describe, expect, it} from 'vitest'
import {createCompletion} from '../create-completion'
import type {EffectQuantity} from '../../../../game/events/effect-contract'

const target: EffectQuantity = {
  id: 'task:rescue',
  kind: 'resolution',
  location: 'location',
  maximum: 1,
  name: '구조',
  resource: null,
  unitValue: 1,
  value: 0,
}

describe('createCompletion', () => {
  it('should derive whole-task completion from actual resolution changes', () => {
    expect(
      createCompletion(
        [target],
        [
          {
            after: 1,
            before: 0,
            location: target.location,
            name: target.name,
            operation: 'resolve',
            target: target.id,
            targetKind: 'resolution',
          },
        ],
      ),
    ).toEqual({
      evidence: [{after: 1, before: 0, required: 1, target: target.id}],
      scope: 'whole-task',
      status: 'complete',
    })
  })
  it('should preserve incomplete resolution when unrelated resources change', () => {
    expect(
      createCompletion(
        [target],
        [
          {
            after: 21,
            before: 20,
            location: 'mothership',
            name: '인구',
            operation: 'gain',
            target: 'population',
            targetKind: 'population',
          },
        ],
      ).status,
    ).toBe('incomplete')
  })
  it('should preserve already completed targets without inventing a new change', () => {
    expect(createCompletion([{...target, value: 1}], []).status).toBe('complete')
  })
  it('should not invent a completion state without a tracked target', () => {
    expect(createCompletion([], [])).toEqual({
      evidence: [],
      scope: 'whole-task',
      status: 'untracked',
    })
  })
})
