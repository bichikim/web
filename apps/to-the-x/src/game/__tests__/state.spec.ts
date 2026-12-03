/** @vitest-environment node */
import {describe, expect, it} from 'vitest'
import {createReadyGame} from './fixtures/departure'
import {createBuildings} from '../facilities'
import {availableResource} from '../state'
describe('availableResource', () => {
  it('should include a remote colony only while its installed transport relay can operate', () => {
    const initial = createReadyGame({cause: 'flare', seed: 731})
    const state = {
      ...initial,
      cargo: {...initial.cargo, metal: 0},
      location: {kind: 'orbit' as const, planet: 'cinder', system: 's-1' as const},
      planets: initial.planets.map((planet) =>
        planet.id === 'verna'
          ? {
              ...planet,
              buildings: createBuildings(planet.id, {
                farm: 2,
                generator: 2,
                relay: 1,
              }),
              colony: true,
              population: 30,
              warehouse: {...planet.warehouse, metal: 77},
            }
          : planet,
      ),
    }
    expect(availableResource(state, 'metal')).toBe(77)
    const disconnected = {
      ...state,
      planets: state.planets.map((planet) => ({
        ...planet,
        buildings: planet.buildings.map((building) =>
          building.kind === 'relay' ? {...building, enabled: false} : building,
        ),
      })),
    }
    expect(availableResource(disconnected, 'metal')).toBe(0)
  })
})
