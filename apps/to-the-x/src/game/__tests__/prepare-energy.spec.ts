/** @vitest-environment node */
import {describe, expect, it} from 'vitest'
import {prepareEnergy} from '../prepare-energy'
import {createReadyGame} from './fixtures/departure'
import {EMPTY_RESOURCES, MODULES} from '../catalog'
import type {ModuleId} from '../types'
const ready = createReadyGame({cause: 'flare', seed: 731})
const state = (count: number, consumables: number) => ({
  ...ready,
  cargo: {...EMPTY_RESOURCES, consumables},
  modules: {...ready.modules, laboratory: count, solar: 4},
  paused: (Object.keys(MODULES) as ModuleId[]).filter(
    (id) => !['laboratory', 'solar'].includes(id),
  ),
  planets: ready.planets.map((planet) => ({...planet, colony: false})),
})
describe('prepareEnergy development demand', () => {
  it('should charge geometric power and consumables once for concentrated onboard development', () => {
    const basic = prepareEnergy(state(2, 10))
    const advanced = prepareEnergy(state(4, 10))
    expect(basic.cargo.consumables).toBe(10)
    expect(advanced.cargo.consumables).toBeCloseTo(9.7)
    expect(advanced.upkeep - basic.upkeep).toBeCloseTo(14)
    expect(advanced.disabled).not.toContain('laboratory')
  })
  it('should stop unsupported advanced modules without draining energy or negative stock', () => {
    const result = prepareEnergy(state(4, 0.2))
    expect(result.disabled).toContain('laboratory')
    expect(result.cargo.consumables).toBe(0.2)
    expect(result.upkeep).toBe(Math.ceil(result.population / 20))
  })
  it('should accept exactly one turn of operating supplies', () => {
    const result = prepareEnergy(state(4, 0.3))
    expect(result.disabled).not.toContain('laboratory')
    expect(result.cargo.consumables).toBe(0)
  })
  it('should consume neither power nor consumables for a paused module', () => {
    const initial = state(4, 10)
    const result = prepareEnergy({...initial, paused: [...initial.paused, 'laboratory' as const]})
    expect(result.cargo.consumables).toBe(10)
    expect(result.upkeep).toBe(Math.ceil(result.population / 20))
  })
})
