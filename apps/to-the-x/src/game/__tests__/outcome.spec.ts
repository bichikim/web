/** @vitest-environment node */
import {describe, expect, it} from 'vitest'
import {advanceTurn, createGame, decodeSave, encodeSave, planOrder} from '../engine'
import {createBuildings} from '../facilities'
import {installedProfessions} from '../facility-workforce'
import {stationId} from '../orbital-station'
import type {GameState} from '../types'
const initial = createGame({cause: 'flare', seed: 731})
describe('journey outcomes', () => {
  it('should end at population zero and preserve the ending on restore', () => {
    const ended = advanceTurn({
      ...initial,
      homeDeadline: 1,
      planets: initial.planets.map((planet) =>
        planet.id === initial.origin.planet ? {...planet, destroyAtTurn: 1} : planet,
      ),
    })
    expect(ended.phase).toBe('lost')
    expect(ended.planets[0].population).toBe(0)
    expect(advanceTurn(ended)).toBe(ended)
    expect(decodeSave(encodeSave(ended))?.phase).toBe('lost')
    expect(initial.planets[0].population).toBe(200)
  })
  it('should let surviving residents continue below the former global minimum', () => {
    const state = {
      ...initial,
      planets: initial.planets.map((planet, index) =>
        index === 0 ? {...planet, population: 30} : planet,
      ),
    }
    expect(advanceTurn(state).phase).not.toBe('lost')
  })
  it('should retain a surviving base after losing the ship and allow replacement construction', () => {
    const target = initial.planets[1]
    const buildings = createBuildings(target.id, {farm: 1, generator: 1, shipyard: 1, solar: 1})
    const state: GameState = {
      ...initial,
      hull: 0,
      mothership: {kind: 'ready' as const},
      planets: initial.planets.map((planet) =>
        planet.id === target.id
          ? {
              ...planet,
              buildings,
              colony: true,
              deposits: {...planet.deposits, 'energy-source': 200, food: 100},
              formation: null,
              habitat: 1,
              orbitalStation: true,
              population: 40,
              professions: installedProfessions(buildings),
              regeneration: 5,
              surveyed: true,
              warehouse: {...planet.warehouse, alloy: 30, consumables: 10, food: 50, metal: 100},
              years: 2000,
            }
          : {...planet, colony: false, population: 0},
      ),
      population: 30,
    }
    const recovered = advanceTurn(state)
    expect(recovered.phase).not.toBe('lost')
    expect(recovered.population).toBe(0)
    expect(recovered.location).toMatchObject({kind: 'orbit', planet: target.id})
    expect(recovered.mothership.kind).toBe('unbuilt')
    expect(planOrder(recovered, {planet: stationId(target.id), type: 'mothership'}).ok).toBe(true)
  })
})
