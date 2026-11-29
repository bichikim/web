import {describe, expect, it} from 'vitest'
import {RoomSeats} from '../room-seats'

describe('RoomSeats', () => {
  it('should open the same participant link in view mode before explicitly taking control', () => {
    const seats = new RoomSeats('ABCDEF')
    const link = seats.playerKey('opponent')
    const first = seats.recover(link)
    const restored = seats.recover(link)
    if (!first || !restored) {
      throw new Error('Expected both clients to enter the assigned seat')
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
    expect(seats.authorize(seats.playerKey('opponent'))).toBeNull()
    expect(seats.recover(host.token)).toBeNull()
    expect(seats.join('wizard')).toBeNull()
    expect(seats.claimed('opponent')).toBe(false)
  })
})
