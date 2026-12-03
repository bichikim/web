/** @vitest-environment node */
import {describe, expect, it} from 'vitest'
import {advanceBase} from '../advance-base'
import {populationChangeAfterEffects, STATUS_EFFECTS, withExtinctionFear} from '../status-effects'
import {createSettlement} from './fixtures/settlement'
import {createGame} from '../create'
import {advanceTurn} from '../turn'
import {decodeSave, encodeSave} from '../save'
import {selfSupportingFleet} from './fixtures/fleet'

const state = createSettlement(300)
const base = state.planets.find((planet) => planet.id === 'talassa')!
describe('population status effects', () => {
  it('should suppress growth after all modifiers without blocking losses', () => {
    const target = withExtinctionFear(base)
    expect(populationChangeAfterEffects(50, target)).toBe(0)
    expect(populationChangeAfterEffects(0, target)).toBe(0)
    expect(populationChangeAfterEffects(-7, target)).toBe(-7)
    expect(STATUS_EFFECTS['fear-of-extinction'].removable).toBe(false)
    expect(advanceBase(base, 'grow').planet.population).toBe(31)
    expect(advanceBase(target, 'grow').planet.population).toBe(30)
    expect(
      advanceBase({...target, buildings: [], warehouse: {...target.warehouse, food: 0}}, 'grow')
        .planet.population,
    ).toBe(28)
  })
  it('should preserve birth suppression on each ship when switching the reference', () => {
    const initial = selfSupportingFleet()
    const next = advanceTurn({
      ...withExtinctionFear(initial),
      birthPolicy: 'grow',
      fleet: initial.fleet!.map((ship) => ({...ship, birthPolicy: 'grow'})),
    })
    expect(next.population + next.children).toBe(initial.population)
    expect(next.fleet!.map((ship) => ship.population + ship.children)).toEqual([41, 41])
    expect(next.populationChange).toBe(2)
  })
  it('should retain the unremovable home effect on reload and discard obsolete victory progress', () => {
    const initial = createGame({cause: 'flare', seed: 731})
    expect(initial.planets[0].statusEffects).toEqual(['fear-of-extinction'])
    const saved = JSON.parse(encodeSave(initial))
    saved.survivalVersion = 3
    saved.stableTurns = 7
    delete saved.populationChange
    delete saved.planets[0].statusEffects
    const restored = decodeSave(JSON.stringify(saved))!
    expect(restored).not.toBeNull()
    expect(restored.planets[0].statusEffects).toEqual(['fear-of-extinction'])
    expect(restored.populationChange).toBe(0)
    expect(restored).not.toHaveProperty('stableTurns')
    expect(decodeSave(encodeSave(restored))).toEqual(restored)
  })
})
