import {describe, expect, it} from 'vitest'
import {systemCrafts} from '../system-crafts'
import {deployedGame} from './fixtures/crafts'
describe('systemCrafts', () => {
  it('should show deployed ships only in the system containing their mission planet', () => {
    const state = deployedGame()
    expect(systemCrafts(state, state.origin.system).map((craft) => craft.id)).toEqual(['scout-1'])
    expect(systemCrafts(state, state.candidate)).toEqual([])
    expect(
      systemCrafts(
        {...state, location: {kind: 'orbit', planet: 'elsewhere', system: state.candidate}},
        state.origin.system,
      ).map((craft) => craft.id),
    ).toEqual(['scout-1'])
  })
  it('should keep abandoned surviving ships visible and remove destroyed or docked ships', () => {
    const state = deployedGame()
    const craft = state.crafts[0]
    expect(
      systemCrafts({...state, crafts: [{...craft, status: 'abandoned'}]}, state.origin.system),
    ).toHaveLength(1)
    expect(systemCrafts({...state, crafts: [{...craft, hull: 0}]}, state.origin.system)).toEqual([])
    expect(
      systemCrafts({...state, crafts: [{...craft, status: 'docked'}]}, state.origin.system),
    ).toEqual([])
  })
})
