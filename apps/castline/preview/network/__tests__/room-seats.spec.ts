import {describe, expect, it} from 'vitest'
import {RoomSeats} from '../room-seats'

describe('RoomSeats', () => {
  it('should consume the invitation and let the claimant recover in view mode', () => {
    const seats = new RoomSeats('ABCDEF')
    const invitation = seats.invitationKey()
    const claim = invitation === undefined ? null : seats.claim(invitation, 0)
    const first = claim?.kind === 'joined' ? claim.seat : null
    if (!first || invitation === undefined) {
      throw new Error('Expected an invitation and a claimed seat')
    }
    const recovery = seats.recoveryKey(first)
    expect(seats.invitationKey()).toBeUndefined()
    expect(recovery).not.toBe(invitation)
    expect(seats.claim(invitation, 0)).toEqual({kind: 'invalid'})

    const restored = seats.claim(recovery, 0)
    if (restored.kind !== 'recovered') {
      throw new Error('Expected the claimant to recover their seat')
    }
    expect(first.side).toBe('opponent')
    expect(restored.seat.side).toBe('opponent')
    expect(restored.seat.token).not.toBe(first.token)
    expect(seats.canControl(first)).toBe(true)
    expect(seats.canControl(restored.seat)).toBe(false)

    seats.takeControl(restored.seat)
    expect(seats.canControl(first)).toBe(false)
    expect(seats.canControl(restored.seat)).toBe(true)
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
    expect(seats.claim(host.token, 0)).toEqual({kind: 'invalid'})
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
  it('should limit recovery issuance per seat before evicting a session', () => {
    const seats = new RoomSeats('ABCDEF')
    const controller = seats.handoff('wizard')
    const opponent = seats.handoff('opponent')
    const recovery = seats.recoveryKey(controller)
    const viewers = Array.from({length: 8}, () => seats.claim(recovery, 0))
    const [oldest, nextOldest] = viewers.flatMap((claim) =>
      claim.kind === 'recovered' ? [claim.seat] : [],
    )
    if (!oldest || !nextOldest) {
      throw new Error('Expected recovered viewer sessions')
    }
    expect(viewers.every(({kind}) => kind === 'recovered')).toBe(true)
    expect(viewers.at(-1)).toMatchObject({evicted: oldest.token, kind: 'recovered'})
    expect(seats.authorize(oldest.token)).toBeNull()
    expect(
      viewers
        .slice(1)
        .every((claim) => claim.kind === 'recovered' && seats.authorize(claim.seat.token) !== null),
    ).toBe(true)

    expect(seats.claim(recovery, 9_999)).toEqual({kind: 'limited'})
    expect(seats.authorize(nextOldest.token)).toEqual(nextOldest)
    expect(seats.canControl(controller)).toBe(true)
    expect(seats.claim(seats.recoveryKey(opponent), 9_999)).toMatchObject({kind: 'recovered'})

    expect(seats.claim(recovery, 10_000)).toMatchObject({
      evicted: nextOldest.token,
      kind: 'recovered',
    })
    expect(seats.authorize(nextOldest.token)).toBeNull()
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
