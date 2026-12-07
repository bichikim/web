import {createGame} from '../../create'
import {copyGame} from '../../state'
import {discoverSystem} from '../../discovery'
const FIXTURE_SEED = 731
const SEARCH_SYSTEMS = 256
const SYSTEM_RADIX = 36
const OBSERVATION_LEVEL = 3
const fixture = (() => {
  const state = copyGame(createGame({cause: 'flare', seed: FIXTURE_SEED}))
  const existing = state.planets.find((planet) => planet.belt !== undefined)
  if (existing !== undefined) {
    state.location = {kind: 'orbit', planet: existing.id, system: existing.system}
    return state
  }
  for (let index = 0; index < SEARCH_SYSTEMS; index += 1) {
    const system = `s-${index.toString(SYSTEM_RADIX)}`
    discoverSystem(state, system, OBSERVATION_LEVEL, true)
    const belt = state.planets.find(
      (planet) => planet.system === system && planet.belt !== undefined,
    )
    if (belt !== undefined) {
      state.location = {kind: 'orbit', planet: belt.id, system}
      return state
    }
  }
  throw new Error('Expected a generated belt fixture')
})()
export const createBeltGame = () => structuredClone(fixture)
