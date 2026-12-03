/** @vitest-environment node */
import {advanceTurn} from '../turn'
import {describe, expect, it} from 'vitest'
import {createGame} from '../create'
import {executeOrder, projectOrders, queueOrder} from '../orders'
import {colonyOutput} from '../economy'
import {FACILITIES} from '../catalog'
import {buildingSpace} from '../facilities'
import {completeFastWork} from '../resolve-turn'
import {decodeSave, encodeSave} from '../save'
import {unassignedPopulation} from '../facility-workforce'
const initial = createGame({cause: 'flare', seed: 731})
describe('facility orders', () => {
  it('should immediately release and refill station staff when switched off and on', () => {
    const home = initial.planets[0]
    const yard = home.buildings.find((building) => building.kind === 'shipyard')!
    const order = {
      building: yard.id,
      planet: `station:${home.id}`,
      type: 'manage-facility' as const,
    }
    const stopped = executeOrder(initial, {...order, action: 'disable'})
    if (!stopped.ok) {
      throw new Error(stopped.reason)
    }
    const base = stopped.state.planets[0]
    expect(base.buildings.find(({id}) => id === yard.id)).toMatchObject({enabled: false, staff: 0})
    expect(base.population).toBe(home.population)
    expect(unassignedPopulation(base)).toBe(unassignedPopulation(home) + yard.staff)

    const restarted = executeOrder(stopped.state, {...order, action: 'enable'})
    if (!restarted.ok) {
      throw new Error(restarted.reason)
    }
    expect(restarted.state.planets[0].buildings.find(({id}) => id === yard.id)).toMatchObject({
      enabled: true,
      staff: yard.staff,
    })
  })
  it('should return staff from a demolished facility to general population', () => {
    const home = initial.planets[0]
    const farm = home.buildings.find((building) => building.kind === 'farm')!
    const result = executeOrder(initial, {
      action: 'demolish',
      building: farm.id,
      planet: home.id,
      type: 'manage-facility',
    })
    expect(result.ok).toBe(true)
    if (!result.ok) {
      throw new Error(result.reason)
    }
    const changed = result.state.planets[0]
    expect(changed.population).toBe(home.population)
    expect(changed.professions.worker).toBe(home.professions.worker - farm.staff)
    expect(unassignedPopulation(changed)).toBe(unassignedPopulation(home) + farm.staff)
  })
  it('should disallow construction on a planet without a colony', () => {
    const base = createGame({cause: 'flare', seed: 731})
    const planets = base.planets.map((planet) =>
      planet.id === base.origin.planet ? {...planet, colony: false} : planet,
    )
    expect(
      queueOrder(
        {...base, planets},
        {facility: 'farm', planet: base.origin.planet, type: 'facility'},
      ),
    ).toEqual({ok: false, reason: 'unavailable'})
  })

  it('should require available residents to start construction', () => {
    const base = createGame({cause: 'flare', seed: 731})
    const state = {
      ...base,
      planets: base.planets.map((planet) => ({
        ...planet,
        population: Object.values(planet.professions).reduce((sum, amount) => sum + amount, 0),
      })),
    }
    expect(unassignedPopulation(state.planets[0])).toBe(0)
    const order = {
      facility: 'farm' as const,
      planet: state.origin.planet,
      type: 'facility' as const,
    }
    expect(queueOrder(state, order)).toEqual({ok: false, reason: 'unavailable'})
  })

  it('should reserve a new facility without altering the current colony', () => {
    const state = createGame({cause: 'flare', seed: 731})
    const home = state.planets.find((planet) => planet.id === state.origin.planet)!
    expect(home.buildings.filter((building) => building.kind === 'generator')).toHaveLength(4)
    const result = queueOrder(state, {facility: 'farm', planet: home.id, type: 'facility'})
    expect(result.ok).toBe(true)
    if (!result.ok) {
      return
    }
    expect(result.state.planets[0].buildings).toHaveLength(home.buildings.length)
    const projected = projectOrders(result.state)
    expect(projected.planets[0].groundConstruction).toHaveLength(1)
    for (const finished of [advanceTurn(advanceTurn(projected)), completeFastWork(projected)]) {
      const base = finished.planets[0]
      expect(base.buildings).toHaveLength(home.buildings.length + 1)
      expect(base.buildings.at(-1)).toMatchObject({kind: 'farm', staff: FACILITIES.farm.personnel})
    }
  })
  it('should change actual power and production when one generator is stopped and restarted', () => {
    const initial = createGame({cause: 'flare', seed: 731})
    const home = initial.planets[0]
    const generator = home.buildings.find((building) => building.kind === 'generator')!
    const off = executeOrder(initial, {
      action: 'disable',
      building: generator.id,
      planet: home.id,
      type: 'manage-facility',
    })
    expect(off.ok).toBe(true)
    if (!off.ok) {
      return
    }
    expect(colonyOutput(off.state.planets[0]).generation).toBe(colonyOutput(home).generation - 9)
    const on = executeOrder(off.state, {
      action: 'enable',
      building: generator.id,
      planet: home.id,
      type: 'manage-facility',
    })
    expect(on.ok).toBe(true)
    if (on.ok) {
      expect(colonyOutput(on.state.planets[0]).generation).toBe(colonyOutput(home).generation)
    }
  })
  it('should upgrade one facility and demolish it without refunding or leaving phantom production', () => {
    const base = createGame({cause: 'flare', seed: 731})
    const initial = {
      ...base,
      planets: base.planets.map((planet) => ({...planet, regeneration: 20})),
    }
    const home = initial.planets[0]
    const farm = home.buildings.find((building) => building.kind === 'farm')!
    const upgraded = executeOrder(initial, {
      action: 'upgrade',
      building: farm.id,
      planet: home.id,
      type: 'manage-facility',
    })
    expect(upgraded.ok).toBe(true)
    if (!upgraded.ok) {
      return
    }
    const complete = advanceTurn(advanceTurn(upgraded.state))
    expect(colonyOutput(complete.planets[0]).food).toBe(colonyOutput(home).food + 6)
    const demolished = executeOrder(complete, {
      action: 'demolish',
      building: farm.id,
      planet: home.id,
      type: 'manage-facility',
    })
    expect(demolished.ok).toBe(true)
    if (!demolished.ok) {
      return
    }
    expect(demolished.state.planets[0].buildings.some((building) => building.id === farm.id)).toBe(
      false,
    )
    expect(colonyOutput(demolished.state.planets[0]).food).toBe(6)
    expect(demolished.state.planets[0].warehouse.metal).toBe(complete.planets[0].warehouse.metal)
    expect(decodeSave(encodeSave(demolished.state))).toEqual(demolished.state)
  })
  it('should reject missing facilities and full building areas atomically', () => {
    const initial = createGame({cause: 'flare', seed: 731})
    expect(
      executeOrder(initial, {
        action: 'demolish',
        building: 'missing',
        planet: initial.origin.planet,
        type: 'manage-facility',
      }),
    ).toEqual({ok: false, reason: 'unavailable'})
    const full = {
      ...initial,
      planets: initial.planets.map((planet) => ({...planet, space: buildingSpace(planet)})),
    }
    expect(
      executeOrder(full, {facility: 'farm', planet: initial.origin.planet, type: 'facility'}),
    ).toEqual({
      ok: false,
      reason: 'capacity',
    })
    expect(full.planets[0].buildings).toEqual(initial.planets[0].buildings)
  })
})
