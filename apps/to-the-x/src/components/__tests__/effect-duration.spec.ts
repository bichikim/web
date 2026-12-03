import {describe, expect, it} from 'vitest'
import {effectDuration} from '../effect-duration'
describe('effectDuration', () => {
  it('should label an infinite effect without a turn count', () => {
    expect(effectDuration({kind: 'infinite'})).toBe('무한')
  })
  it('should display the supplied remaining turns for a finite effect', () => {
    expect(effectDuration({kind: 'finite', remainingTurns: 3})).toBe('남은 90일')
    expect(effectDuration({kind: 'finite', remainingTurns: 1})).toBe('남은 30일')
    expect(effectDuration({kind: 'finite', remainingTurns: 0})).toBe('남은 0일')
  })
})
