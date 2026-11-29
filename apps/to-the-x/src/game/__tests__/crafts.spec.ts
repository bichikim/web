/** @vitest-environment node */
import {describe, expect, it} from 'vitest'
import {createGame} from '../create'
import {advanceCrafts, createCraft} from '../crafts'
import {cargoCapacity, cargoSpace, copyGame} from '../state'

const initial = createGame({cause: 'flare', seed: 731})

describe('advanceCrafts', () => {
  it('should transmit the last extracted metal without recalling the miner', () => {
    const state = copyGame(initial)
    const planet = state.planets.find((entry) => entry.id === state.origin.planet)!
    state.mothership = {kind: 'ready'}
    state.hull = 100
    state.energy = 12
    state.cargo.food = 10
    state.cargo.consumables = 10
    planet.deposits.metal = 1
    state.crafts = [
      {
        ...createCraft('miner', 'miner', 'miner'),
        energy: 0,
        job: 'metal',
        planet: planet.id,
        status: 'working',
      },
    ]
    advanceCrafts(state)
    expect(state.crafts[0]).toMatchObject({hold: {metal: 0}, status: 'working'})
    expect(state.cargo).toMatchObject({consumables: 9.75, food: 9, metal: 1})
    expect(state.energy).toBe(10)
    expect(planet.deposits.metal).toBe(0)
  })

  it('should share a nearby colony power budget while holding cargo outside the mothership range', () => {
    const state = copyGame(initial)
    const site = state.planets.find((entry) => entry.id !== state.origin.planet)!
    const home = state.planets.find((entry) => entry.id === state.origin.planet)!
    site.colony = true
    site.x = home.x + 1_000
    site.deposits.metal = 10
    site.warehouse.food = 4
    site.warehouse.consumables = 1
    state.mothership = {kind: 'ready'}
    state.hull = 100
    state.crafts = ['first', 'second'].map((id) => ({
      ...createCraft(id, id, 'miner'),
      job: 'metal',
      planet: site.id,
      status: 'working',
    }))
    const power = new Map([[site.id, {energy: 2, reservedConsumables: 0}]])
    advanceCrafts(state, power)
    expect(power.get(site.id)?.energy).toBe(0)
    expect(site.warehouse).toMatchObject({consumables: 0.75, food: 3})
    expect(state.crafts.map((craft) => craft.hold.metal)).toEqual([1, 0])
    expect(state.cargo.metal).toBe(0)
    expect(site.deposits.metal).toBe(9)
  })

  it('should retain cargo at the extraction site until the mothership has room', () => {
    const state = copyGame(initial)
    const planet = state.planets.find((entry) => entry.id === state.origin.planet)!
    state.mothership = {kind: 'ready'}
    state.hull = 100
    state.cargo.metal = cargoCapacity(state)
    planet.deposits.metal = 0
    state.crafts = [
      {
        ...createCraft('miner', 'miner', 'miner'),
        hold: {...initial.cargo, metal: 3},
        job: 'metal',
        planet: planet.id,
        status: 'working',
      },
    ]
    advanceCrafts(state)
    expect(state.crafts[0].hold.metal).toBe(3)
    state.cargo.metal -= 2
    advanceCrafts(state)
    expect(state.crafts[0]).toMatchObject({hold: {metal: 1}, status: 'working'})
    expect(cargoSpace(state)).toBe(cargoCapacity(state))
  })

  it('should begin one exploration event only when actual local survey work starts', () => {
    const state = copyGame(initial)
    state.mothership = {kind: 'ready'}
    state.modules.exploration = 1
    state.disabled = []
    const planet = state.planets.find((entry) => entry.id !== state.origin.planet)!
    planet.explorationChance = 1
    state.crafts = [
      {
        ...createCraft('probe', 'probe', 'scout'),
        job: 'survey',
        planet: planet.id,
        remaining: 1,
        status: 'outbound',
      },
    ]
    advanceCrafts(state)
    expect(planet.explorationRoll).toBeUndefined()
    expect(planet.surveyed).toBe(false)
    advanceCrafts(state)
    expect(planet.surveyed).toBe(true)
    expect(state.explorations).toHaveLength(1)
    advanceCrafts(state)
    expect(state.explorations).toHaveLength(1)
  })
  it('should not reveal resources or draw an event while the exploration module is stopped', () => {
    const state = copyGame(initial)
    const planet = state.planets.find((entry) => entry.id !== state.origin.planet)!
    state.crafts = [
      {
        ...createCraft('probe', 'probe', 'scout'),
        job: 'survey',
        planet: planet.id,
        status: 'working',
      },
    ]
    advanceCrafts(state)
    expect(planet.surveyed).toBe(false)
    expect(planet.explorationRoll).toBeUndefined()
    expect(state.crafts[0].energy).toBe(0)
  })

  it('should unload retained cargo when docked and space becomes available without flight energy', () => {
    const state = copyGame(initial)
    state.cargo.metal = cargoCapacity(state)
    state.crafts = [
      {
        ...createCraft('miner', 'miner', 'miner'),
        hold: {...state.cargo, metal: 24},
        remaining: 1,
        status: 'returning',
      },
    ]
    advanceCrafts(state)
    expect(state.crafts[0]).toMatchObject({hold: {metal: 24}, status: 'docked'})
    state.cargo.metal -= 6
    state.crafts[0].energy = 0
    advanceCrafts(state)
    expect(state.crafts[0].hold.metal).toBe(18)
    expect(cargoSpace(state)).toBe(cargoCapacity(state))
    advanceCrafts(state)
    expect(state.crafts[0].hold.metal).toBe(18)
    state.cargo.metal -= 20
    advanceCrafts(state)
    expect(state.crafts[0].hold.metal).toBe(0)
    expect(cargoSpace(state)).toBe(cargoCapacity(state) - 2)
  })

  it('should share actual remaining space across docked craft and leave away cargo aboard', () => {
    const state = copyGame(initial)
    state.cargo.metal = cargoCapacity(state) - 8
    state.crafts = ['first', 'second'].map((id) => ({
      ...createCraft(id, id, 'miner'),
      hold: {...initial.cargo, food: 6},
    }))
    state.crafts.push({
      ...createCraft('away', 'away', 'miner'),
      hold: {...initial.cargo, 'energy-source': 5},
      status: 'working',
    })
    advanceCrafts(state)
    expect(state.cargo.food).toBe(8)
    expect(state.crafts.map((craft) => craft.hold.food)).toEqual([0, 4, 0])
    expect(state.crafts[2].hold['energy-source']).toBe(5)
    expect(cargoSpace(state)).toBe(cargoCapacity(state))
  })
})
