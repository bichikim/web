import {describe, expect, it} from 'vitest'
import {randomDraft} from '../random-draft'
import {composeEvent} from '../compose'

describe('randomDraft', () => {
  it.each([0, 1, 731, 4294967295])(
    'should select compatible, achievable combinations for seed %i',
    (seed) => {
      expect(composeEvent(randomDraft(seed)).ok).toBe(true)
      expect(randomDraft(seed)).toEqual(randomDraft(seed))
    },
  )
  it('should vary more than amounts across independent seeds', () => {
    const drafts = Array.from({length: 24}, (_, seed) => randomDraft(seed))
    expect(drafts.every((draft) => ['exploration', 'operation'].includes(draft.trigger))).toBe(true)
    expect(drafts.some((draft) => String(draft.place) === 'transit')).toBe(false)
    for (const field of ['place', 'trigger', 'preset', 'task'] as const) {
      expect(new Set(drafts.map((draft) => draft[field])).size).toBeGreaterThan(1)
    }
  })
})
