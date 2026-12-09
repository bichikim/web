import {describe, expect, it} from 'vitest'
import {advanceTurn} from '../turn'
import {selfSupportingFleet} from './fixtures/fleet'
import {decodeSave, encodeSave} from '../save'
describe('fleet survival', () => {
  it('should keep a growing fleet playable beyond the former automatic victory threshold', () => {
    let state = {...selfSupportingFleet(), birthPolicy: 'grow' as const}
    const first = state.turn
    for (let turn = 0; turn < 16; turn += 1) {
      state = advanceTurn(state) as typeof state
      expect(state.phase).toBe('journey')
      expect(state.populationChange).toBeGreaterThan(0)
    }
    expect(state.turn).toBe(first + 16)
    expect(state.planets.every((planet) => !planet.colony)).toBe(true)
  })
  it('should keep a non-growing fleet playable', () => {
    const initial = selfSupportingFleet()
    const next = advanceTurn({...initial, fleet: initial.fleet!.slice(0, 1)})
    expect(next.phase).toBe('journey')
    expect(next.populationChange).toBe(0)
  })
  it('should still lose when no living population remains anywhere', () => {
    const initial = selfSupportingFleet()
    const state = {
      ...initial,
      children: 0,
      fleet: initial.fleet!.map((ship) => ({...ship, children: 0, population: 0})),
      population: 0,
    }
    const next = advanceTurn(state)
    expect(next.phase).toBe('lost')
    expect(advanceTurn(next)).toBe(next)
  })
  it('should resume a formerly won save without discarding progress', () => {
    const initial = selfSupportingFleet()
    const save = JSON.parse(encodeSave(initial))
    const restored = decodeSave(
      JSON.stringify({...save, phase: 'won', stableTurns: 8, survivalVersion: 4}),
    )!
    expect(restored.phase).toBe('journey')
    expect(restored.population).toBe(initial.population)
    expect(restored.turn).toBe(initial.turn)
    expect(advanceTurn(restored).turn).toBe(initial.turn + 1)
  })
  it('should continue from another mothership after losing the reference ship and preserve it on reload', () => {
    const next = advanceTurn({...selfSupportingFleet(), hull: 0})
    expect(next.phase).toBe('journey')
    expect(next.shipId).toBe('mothership-2')
    expect(next.hull).toBe(100)
    expect(decodeSave(encodeSave(next))).toEqual(next)
  })
})
