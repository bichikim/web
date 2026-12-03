/** @vitest-environment node */
import {describe, expect, it} from 'vitest'
import {createGame} from '../create'
import {createCraft} from '../crafts'
import {steadyEconomy} from '../steady-economy'

const initial = createGame({cause: 'flare', seed: 731})

describe('steadyEconomy', () => {
  it('should reject apparent replenishment that consumes retained craft reserves', () => {
    const craft = {
      ...createCraft('miner', 'miner', 'miner'),
      hold: {...initial.cargo, 'energy-source': 5},
    }
    const before = {...initial, crafts: [craft]}
    const after = {
      ...before,
      cargo: {...before.cargo, 'energy-source': 2},
      crafts: [{...craft, hold: {...craft.hold, 'energy-source': 3}}],
    }
    expect(steadyEconomy(before, after)).toBe(false)
    expect(steadyEconomy(before, before)).toBe(true)
  })
})
