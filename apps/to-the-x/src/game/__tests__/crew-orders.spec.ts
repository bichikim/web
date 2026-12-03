/** @vitest-environment node */
import {describe, expect, it} from 'vitest'
import {createGame} from '../create'
import {executeOrder} from '../orders'
import {installedProfessions} from '../facility-workforce'
import {createBuildings} from '../facilities'
import {copyGame, totalPopulation} from '../state'

const initial = createGame({cause: 'flare', seed: 731})

describe('transferResources', () => {
  it.each(['crew', 'worker', 'researcher'] as const)(
    'should automatically staff a facility after transferring %s',
    (profession) => {
      const state = copyGame(initial)
      const home = state.planets[0]
      home.population = 5
      home.buildings = createBuildings(home.id, {farm: 1})
      home.buildings[0].staff = 5
      home.professions = installedProfessions(home.buildings)
      state.mothership = {kind: 'ready'}
      state.hull = 100
      state.population = 34
      state.professions = {crew: 29, researcher: 0, worker: 0}
      state.professions[profession] += 5
      state.energy = 100
      const before = totalPopulation(state)
      const result = executeOrder(state, {
        amount: 5,
        direction: 'to-base',
        planet: home.id,
        resource: 'population',
        type: 'transfer',
      })
      if (!result.ok) {
        throw new Error(result.reason)
      }
      expect(totalPopulation(result.state)).toBe(before)
      expect(result.state.professions.crew).toBe(29)
      expect(result.state.planets[0].professions).toEqual({crew: 0, researcher: 0, worker: 10})
      expect(result.state.planets[0].buildings[0].staff).toBe(10)
    },
  )
})
