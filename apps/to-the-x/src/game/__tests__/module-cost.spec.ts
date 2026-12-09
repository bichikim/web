import {describe, expect, it} from 'vitest'
import {moduleCost} from '../module-cost'
import type {GameState} from '../types'
import {MODULES} from '../catalog'
const state = (count: number, sections = 1): Pick<GameState, 'modules' | 'sections'> => ({
  modules: Object.fromEntries(
    Object.keys(MODULES).map((id) => [id, count]),
  ) as GameState['modules'],
  sections,
})
describe('moduleCost', () => {
  it('should preserve basic installation costs and increase further concentration geometrically', () => {
    expect(moduleCost(state(0), 'laboratory')).toEqual({consumables: 2, metal: 24})
    expect(moduleCost(state(1), 'laboratory')).toEqual({consumables: 2, metal: 24})
    expect(moduleCost(state(2), 'laboratory')).toEqual({consumables: 4, metal: 39})
    expect(moduleCost(state(3), 'laboratory')).toEqual({consumables: 6, metal: 62})
  })
  it('should price structural expansion from the current number of sections', () => {
    expect(moduleCost(state(0), 'section')).toEqual({metal: 32})
    expect(moduleCost(state(0, 2), 'section')).toEqual({metal: 52})
    expect(moduleCost(state(0, 3), 'section')).toEqual({metal: 82})
  })
})
