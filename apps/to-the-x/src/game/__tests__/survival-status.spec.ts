/** @vitest-environment node */
import {describe, expect, it} from 'vitest'
import {createSettlement} from './fixtures/settlement'
import {survivalStatus} from '../survival-status'

describe('survivalStatus', () => {
  it('should require both a thousand-year environment and a hundred-turn resource forecast', () => {
    expect(survivalStatus(createSettlement(100)).viable).toBe(true)
    expect(survivalStatus(createSettlement(99)).viable).toBe(false)
    const state = createSettlement(100)
    expect(
      survivalStatus({...state, planets: state.planets.map((planet) => ({...planet, years: 999}))})
        .viable,
    ).toBe(false)
  })
})
