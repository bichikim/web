import {describe, expect, it} from 'vitest'
import {DEFAULT_PLAYER} from '../../../game/events/player-context'
import {composeContext} from '../compose-context'
import {contextDraft} from '../context-draft'
import {contextOptions} from '../context-options'

describe('composeContext', () => {
  it.each(['rescue', 'breakdown', 'signal'] as const)(
    'should supply compatible %s metadata and player context for every selectable place',
    (kind) => {
      const initial = contextDraft(7, kind)
      for (const place of contextOptions(kind).places) {
        const draft = contextDraft(7, kind, {...initial, locationName: '아르카', place: place.id})
        const context = composeContext(draft, DEFAULT_PLAYER)
        expect(context).not.toBeNull()
        expect(context?.place.id).toBe(place.id)
        expect(context?.locationName).toBe('아르카')
        expect(context?.planet?.name ?? '아르카').toBe('아르카')
        expect(context?.resolutionMethod.id).toBe(draft.task)
        expect(context?.player.current).toEqual(DEFAULT_PLAYER.current)
        expect(context?.research).toMatchObject({maximumLevel: 10, minimumLevel: 0})
        expect(context).not.toHaveProperty('hiddenFact')
        expect(context).not.toHaveProperty('facts')
        expect(context).not.toHaveProperty('choiceRules')
      }
    },
  )

  it('should reject invalid location names and impossible deadlines instead of returning stale input', () => {
    const draft = contextDraft(7, 'rescue')
    expect(composeContext({...draft, locationName: ' '}, DEFAULT_PLAYER)).toBeNull()
    expect(composeContext({...draft, deadline: 1, minimumTurns: 2}, DEFAULT_PLAYER)).toBeNull()
  })
})
