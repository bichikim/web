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
