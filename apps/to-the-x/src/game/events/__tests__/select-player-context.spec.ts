import {describe, expect, it} from 'vitest'
import {DEFAULT_PLAYER} from '../player-context'
import {selectPlayerContext} from '../select-player-context'

describe('selectPlayerContext', () => {
  it('should send bounded recent and relevant decisions rather than the whole history', () => {
    const decisions = Array.from({length: 12}, (_, index) => ({
      choice: 'resolve' as const,
      id: String(index),
      importance: 5,
      place: index === 0 ? '파코토' : '다른 곳',
      summary: `선택 ${index}`,
      task: 'analysis' as const,
    }))
    const result = selectPlayerContext({...DEFAULT_PLAYER, decisions}, '파코토', 'repair')
    expect(result.decisions).toHaveLength(3)
    expect(result.decisions.map((entry) => entry.id)).toEqual(
      expect.arrayContaining(['0', '10', '11']),
    )
    expect(decisions).toHaveLength(12)
  })
})
