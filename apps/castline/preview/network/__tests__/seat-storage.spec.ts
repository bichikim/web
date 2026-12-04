/** @vitest-environment jsdom */
import {beforeEach, describe, expect, it} from 'vitest'
import {type RoomTicket} from '../protocol'
import {forgetSeat, forgetTabSeat, recentSeats, restoreSeat, saveSeat} from '../seat-storage'

const wizard: RoomTicket = {code: 'ABCDEF', side: 'wizard', token: 'a'.repeat(32)}
const opponent: RoomTicket = {...wizard, side: 'opponent', token: 'b'.repeat(32)}

describe('seat storage', () => {
  beforeEach(() => {
    sessionStorage.clear()
    localStorage.clear()
  })

  it('should only recover seats saved in this tab even when the profile has legacy seats', () => {
    localStorage.setItem('castline.recent-seats', JSON.stringify([wizard, opponent]))
    expect(recentSeats()).toEqual([])

    sessionStorage.setItem(`castline.seat.${wizard.code}`, JSON.stringify(wizard))
    const restored = restoreSeat(wizard.code)
    expect(restored).toEqual(wizard)
    if (restored === null) {
      throw new Error('Expected the active seat to survive an upgrade')
    }
    saveSeat(restored)
    forgetTabSeat(wizard)

    expect(restoreSeat(wizard.code)).toBeNull()
    expect(recentSeats()).toEqual([wizard])
  })

  it('should replace a previous seat in the same tab and remove a forgotten room', () => {
    const otherRoom = {...wizard, code: 'ZYXWVU', token: 'c'.repeat(32)}
    saveSeat(wizard)
    saveSeat(otherRoom)
    saveSeat(opponent)

    expect(restoreSeat(wizard.code)).toEqual(opponent)
    expect(recentSeats()).toEqual([opponent, otherRoom])

    forgetSeat(opponent)
    expect(restoreSeat(wizard.code)).toBeNull()
    expect(recentSeats()).toEqual([otherRoom])
  })
})
