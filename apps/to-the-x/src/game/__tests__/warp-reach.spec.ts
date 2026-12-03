import {describe, expect, it, vi} from 'vitest'
import * as galaxy from '../generation/galaxy'
import {BALANCE} from '../balance'
import {warpReach} from '../warp-reach'

const state = {
  galaxy: 'barred' as const,
  location: {kind: 'orbit' as const, planet: 'home', system: 's-0'},
  seed: 731,
  upgrades: [],
}

describe('warpReach', () => {
  it('should include the exact range limit and reject any excess', () => {
    vi.spyOn(galaxy, 'systemDistance')
      .mockReturnValueOnce(BALANCE.warpRange)
      .mockReturnValueOnce(BALANCE.warpRange + 0.001)
    expect(warpReach(state, 's-1').reachable).toBe(true)
    expect(warpReach(state, 's-1').reachable).toBe(false)
  })
  it('should stop the displayed reachable segment at the same maximum used for travel', () => {
    const reach = warpReach(state, 's-1')
    expect(reach.maximum).toBe(BALANCE.warpRange)
    expect(reach.reachable).toBe(reach.distance <= reach.maximum)
    expect(reach.fraction).toBeCloseTo(Math.min(1, reach.maximum / reach.distance))
  })
  it('should extend the range only when the navigation upgrade is installed on the mothership', () => {
    expect(warpReach({...state, upgrades: ['navigation']}, 's-1').maximum).toBe(
      BALANCE.warpRange * BALANCE.navigationMultiplier,
    )
  })
  it('should reject the current system, missing systems and a departure during transit', () => {
    expect(warpReach(state, 's-0').reachable).toBe(false)
    expect(warpReach(state, 'missing').reachable).toBe(false)
    expect(
      warpReach(
        {...state, location: {from: 's-0', kind: 'warp', remaining: 1, surveyed: true, to: 's-1'}},
        's-2',
      ).reachable,
    ).toBe(false)
  })
})
