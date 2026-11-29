import {describe, expect, it} from 'vitest'
import {settlementStatus} from '../settlement-status'
import {colonyOutput} from '../facilities'
import {copyGame} from '../state'
import {createSettlement} from './fixtures/settlement'

describe('settlementStatus', () => {
  it('should apply the existing local research bonus without a removed habitat facility', () => {
    const state = copyGame(createSettlement(200))
    const base = state.planets.find((planet) => planet.id === 'talassa')!
    base.habitat = 0.89
    expect(colonyOutput(base).habitat).toBeCloseTo(0.89)
    base.upgrades = ['cultivation']
    expect(colonyOutput(base).habitat).toBeCloseTo(0.9)
  })
  it('should classify by effective habitat and actual survival rather than home identity', () => {
    const state = copyGame(createSettlement(200))
    const base = state.planets.find((planet) => planet.id === 'talassa')!
    base.habitat = 0.9
    expect(settlementStatus(base, state.turn)).toBe('colony')
    base.habitat = 0.89
    expect(settlementStatus(base, state.turn)).toBe('outpost')
    base.habitat = 0.95
    base.years = 999
    expect(settlementStatus(base, state.turn)).toBe('outpost')
    base.years = 2000
    base.destroyAtTurn = state.turn + 6
    expect(settlementStatus(base, state.turn)).toBe('outpost')
  })
})
