import {describe, expect, it} from 'vitest'
import {claimHandoff, type Handoffs, issueHandoff} from '../handoff'

describe('room handoff', () => {
  it('should grant access once to the issuing seat in the same room', () => {
    const room: Handoffs = {}
    const link = issueHandoff(room, 'opponent', 0)
    expect(claimHandoff({}, link, 0)).toBeUndefined()
    expect(claimHandoff(room, link, 0)).toBe('opponent')
    expect(claimHandoff(room, link, 0)).toBeUndefined()
  })

  it('should invalidate an earlier link for the same seat', () => {
    const room: Handoffs = {}
    const previous = issueHandoff(room, 'wizard', 0)
    const latest = issueHandoff(room, 'wizard', 0)
    expect(claimHandoff(room, previous, 0)).toBeUndefined()
    expect(claimHandoff(room, latest, 0)).toBe('wizard')
  })

  it('should reject an expired link', () => {
    const room: Handoffs = {}
    const link = issueHandoff(room, 'wizard', 0)
    expect(claimHandoff(room, link, 600_000)).toBeUndefined()
  })
})
