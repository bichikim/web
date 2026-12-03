import {describe, expect, it} from 'vitest'
import {generateSystem} from '../../game/generation/universe'
import {deployedGame} from '../../game/__tests__/fixtures/crafts'
import {systemPlanets} from '../system-planets'
const initial = deployedGame()
const generated = generateSystem(731, 's-gr').planets
const moon = generated.find((planet) => planet.satellite !== undefined)!
const small = {...moon, formation: {...moon.formation!, radius: 0.01}, id: 'legacy-small'}
const state = {...initial, planets: [...initial.planets, ...generated, small]}
describe('systemPlanets', () => {
  it('should omit unused legacy small moons without changing saved bodies', () => {
    const before = structuredClone(state)
    expect(systemPlanets(state, moon.system, initial.origin.planet)).toContain(moon)
    expect(systemPlanets(state, moon.system, initial.origin.planet)).not.toContain(small)
    expect(state).toEqual(before)
  })
  it('should retain selected, settled and fleet-occupied legacy moons', () => {
    expect(systemPlanets(state, moon.system, small.id)).toContain(small)
    const settled = {...small, colony: true}
    expect(systemPlanets({...state, planets: [settled]}, moon.system, '')).toContain(settled)
    expect(
      systemPlanets(
        {...state, location: {kind: 'orbit', planet: small.id, system: moon.system}},
        moon.system,
        '',
      ),
    ).toContain(small)
  })
  it('should keep a deployed or abandoned craft destination visible while filtering other systems', () => {
    const craft = {...initial.crafts[0], planet: small.id, status: 'abandoned' as const}
    const visible = systemPlanets({...state, crafts: [craft]}, moon.system, '')
    expect(visible).toContain(small)
    expect(visible.every((planet) => planet.system === moon.system)).toBe(true)
  })
})
