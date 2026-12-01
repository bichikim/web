import {describe, expect, it} from 'vitest'
import {RoomSeats} from '../room-seats'

describe('RoomSeats', () => {
  it('should consume the invitation and let the claimant recover in view mode', () => {
    const seats = new RoomSeats('ABCDEF')
    const invitation = seats.invitationKey()
    const first = invitation === undefined ? null : seats.recover(invitation)
    if (!first || invitation === undefined) {
      throw new Error('Expected an invitation and a claimed seat')
    }
    const recovery = seats.recoveryKey(first)
    expect(seats.invitationKey()).toBeUndefined()
    expect(recovery).not.toBe(invitation)
    expect(seats.recover(invitation)).toBeNull()

    const restored = seats.recover(recovery)
    if (!restored) {
      throw new Error('Expected the claimant to recover their seat')
    }
    expect(first.side).toBe('opponent')
    expect(restored.side).toBe('opponent')
    expect(restored.token).not.toBe(first.token)
    expect(seats.canControl(first)).toBe(true)
    expect(seats.canControl(restored)).toBe(false)

    seats.takeControl(restored)
    expect(seats.canControl(first)).toBe(false)
    expect(seats.canControl(restored)).toBe(true)
    expect(seats.authorize(first.token)).toEqual(first)
  })

  it('should preserve the other reserved seat and keep its link separate from session credentials', () => {
    const seats = new RoomSeats('ABCDEF')
    const host = seats.join('wizard')
    if (!host) {
      throw new Error('Expected the host seat to be available')
    }
    expect(seats.claimed('opponent')).toBe(false)
    expect(seats.authorize(seats.invitationKey())).toBeNull()
    expect(seats.recover(host.token)).toBeNull()
    expect(() => seats.recoveryKey({...host, side: 'opponent'})).toThrow()
    expect(seats.join('wizard')).toBeNull()
    expect(seats.claimed('opponent')).toBe(false)
  })
  it('should consume the invitation when a guest joins by room code', () => {
    const seats = new RoomSeats('ABCDEF')
    expect(seats.invitationKey()).toBeDefined()
    expect(seats.join('opponent')).not.toBeNull()
    expect(seats.invitationKey()).toBeUndefined()
  })
  it('should keep the controller and most recent viewers within the per-seat limit', () => {
    const seats = new RoomSeats('ABCDEF')
    const controller = seats.handoff('wizard')
    const opponent = seats.handoff('opponent')
    const recovery = seats.recoveryKey(controller)
    const viewers = Array.from({length: 8}, () => seats.recover(recovery))
    const oldest = viewers[0]
    expect(oldest).not.toBeNull()
    expect(seats.authorize(oldest?.token)).toBeNull()
    expect(viewers.slice(1).every((seat) => seats.authorize(seat?.token) !== null)).toBe(true)
    expect(seats.canControl(controller)).toBe(true)
    expect(seats.authorize(opponent.token)).toEqual(opponent)
  })

  it('should limit transfers independently for each seat', () => {
    const seats = new RoomSeats('ABCDEF')

    expect(seats.reserveTransfer('wizard', 1_000)).toBe(true)
    expect(seats.reserveTransfer('wizard', 1_001)).toBe(true)
    expect(seats.reserveTransfer('wizard', 5_999)).toBe(false)
    expect(seats.reserveTransfer('opponent', 5_999)).toBe(true)
    expect(seats.reserveTransfer('wizard', 6_000)).toBe(true)
    expect(seats.reserveTransfer('wizard', 6_000)).toBe(false)
  })
})
