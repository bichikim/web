import {describe, expect, it} from 'vitest'
import {createGame} from '../../create'
import {systemEncounter} from '../encounter'

describe('systemEncounter', () => {
  it('should surface a drone encounter in any generated system containing drones', () => {
    const state = createGame({cause: 'flare', seed: 731})
    const world = {
      ...state,
      planets: state.planets.map((planet, index) => ({
        ...planet,
        drones: index === 0 ? ('sleeping' as const) : ('none' as const),
      })),
    }
    expect(systemEncounter(world, state.origin.system)).toBe('drones')
    expect(world.random).toBe(state.random)
  })
  it('should choose other arrival events reproducibly without consuming the turn random sequence', () => {
    const state = createGame({cause: 'flare', seed: 731})
    const world = {
      ...state,
      planets: state.planets.map((planet) => ({...planet, drones: 'none' as const})),
    }
    expect(systemEncounter(world, state.origin.system)).toBe(
      systemEncounter(world, state.origin.system),
    )
    expect(world.random).toBe(state.random)
  })
})
