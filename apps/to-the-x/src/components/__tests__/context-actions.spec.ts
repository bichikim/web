import {describe, expect, it} from 'vitest'
import {INITIAL_MODULES} from '../../game/departure'
import {nearbySystem} from '../../game/__tests__/fixtures/nearby'
import {stationId} from '../../game/orbital-station'
import {createGame} from '../../game/create'
import {contextActions} from '../context-actions'
const initial = createGame({cause: 'flare', seed: 731})
describe('contextActions', () => {
  it('should offer home construction at the home station without requiring a mothership', () => {
    expect(contextActions(initial, stationId(initial.origin.planet), 'system')).toContain(
      'mothership',
    )
    expect(contextActions(initial, initial.origin.system, 'galaxy')).toEqual([])
  })
  it('should target remote stars with navigation actions and keep planetary actions local', () => {
    const state = {
      ...initial,
      disabled: [],
      energy: 100,
      hull: 100,
      modules: {...INITIAL_MODULES, observatory: 1},
      mothership: {kind: 'ready' as const},
      population: 30,
      professions: {crew: 30, researcher: 0, worker: 0},
      sections: 1,
    }
    expect(contextActions(state, nearbySystem(state), 'galaxy')).toEqual([
      'analyze',
      'route',
      'warp',
    ])
    expect(contextActions(state, initial.origin.system, 'galaxy')).toEqual([])
    expect(contextActions(state, initial.origin.planet, 'system')).toContain('facility')
    expect(contextActions(state, 'nonexistent-planet', 'system')).toEqual([])
    expect(contextActions(state, state.shipId ?? 'mothership', 'ship')).toContain(
      'dismantle-module',
    )
  })
})
