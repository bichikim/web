import {describe, expect, it} from 'vitest'
import {createGame} from '../create'
import {galaxyCatalog} from '../generation/galaxy'
import {routeBetween} from '../routes'

describe('routeBetween', () => {
  it('should provide an actual travel route to every galaxy star without requiring discovery', () => {
    const state = createGame({cause: 'flare', seed: 731})
    for (const system of galaxyCatalog(state).systems.filter(
      (entry) => entry.id !== state.origin.system,
    )) {
      const route = routeBetween(state, state.origin.system, system.id)
      expect(route?.from).toBe(state.origin.system)
      expect(route?.to).toBe(system.id)
      expect(route?.required).toBeGreaterThan(0)
    }
    expect(state.stars).toHaveLength(1)
    expect(state.routes).toHaveLength(0)
  })
})
