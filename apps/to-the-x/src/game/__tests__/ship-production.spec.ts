/** @vitest-environment node */
import {expect, it} from 'vitest'
import {EMPTY_RESOURCES} from '../catalog'
import {createGame} from '../create'
import {applyShipProduction, shipProduction} from '../ship-production'
import {cargoCapacity, cargoSpace, copyGame} from '../state'

const initial = createGame({cause: 'flare', seed: 731})

it('should fit input-limited manufacturing into the remaining cargo space', () => {
  const state = copyGame({
    ...initial,
    disabled: initial.disabled.filter((module) => module !== 'workshop'),
    hull: 100,
    modules: {...initial.modules, workshop: 2},
    mothership: {kind: 'ready'},
    planets: [],
    population: 20,
    professions: {crew: 0, researcher: 0, worker: 20},
  })
  const capacity = cargoCapacity(state)
  state.cargo = {...EMPTY_RESOURCES, food: capacity - 2, metal: 1}
  expect(cargoSpace(state)).toBe(capacity - 1)

  const production = shipProduction(state)
  expect(production.flows[0]).toMatchObject({
    consumed: {metal: 0.5},
    id: 'workshop',
    produced: {consumables: 1.5},
  })
  applyShipProduction(state, production)

  expect(cargoSpace(state)).toBe(capacity)
  expect(state.cargo.metal).toBe(0.5)
  expect(state.cargo.consumables).toBe(1.5)
})

it.each([
  {alloy: 0, children: 4, consumables: 7.5, module: 'cloning', workshops: 3},
  {alloy: 2, children: 0, consumables: 4.5, module: 'foundry', workshops: 1},
] as const)(
  'should keep $module running while manufacturing fills the cargo it frees',
  ({module, workshops, children, alloy, consumables}) => {
    const state = copyGame({
      ...initial,
      disabled: initial.disabled.filter((id) => id !== module && id !== 'workshop'),
      hull: 100,
      modules: {...initial.modules, [module]: 1, workshop: workshops},
      mothership: {kind: 'ready'},
      planets: [],
      population: 35,
      professions: {crew: 0, researcher: 0, worker: 35},
    })
    const capacity = cargoCapacity(state)
    state.cargo = {...EMPTY_RESOURCES, consumables: 3, food: capacity - 13, metal: 10}
    expect(cargoSpace(state)).toBe(capacity)

    applyShipProduction(state, shipProduction(state))

    expect(state.children).toBe(children)
    expect(state.cargo.alloy).toBe(alloy)
    expect(state.cargo.consumables).toBe(consumables)
    expect(cargoSpace(state)).toBe(capacity)
  },
)

it('should limit cargo output when the inputs come from a nearby colony', () => {
  const state = copyGame({
    ...initial,
    disabled: initial.disabled.filter((id) => id !== 'foundry' && id !== 'workshop'),
    hull: 100,
    modules: {...initial.modules, foundry: 1, workshop: 1},
    mothership: {kind: 'ready'},
    population: 20,
    professions: {crew: 0, researcher: 0, worker: 20},
  })
  const [colony] = state.planets.filter((planet) => planet.colony)
  state.location = {kind: 'orbit', planet: colony.id, system: colony.system}
  colony.warehouse.metal = 10
  const capacity = cargoCapacity(state)
  state.cargo = {...EMPTY_RESOURCES, food: capacity - 1}

  applyShipProduction(state, shipProduction(state))

  expect(state.cargo.alloy).toBeCloseTo(0.4)
  expect(state.cargo.consumables).toBeCloseTo(0.6)
  expect(colony.warehouse.metal).toBeCloseTo(9.2)
  expect(cargoSpace(state)).toBe(capacity)
})
