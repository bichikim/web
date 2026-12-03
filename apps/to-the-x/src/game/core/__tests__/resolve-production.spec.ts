/** @vitest-environment node */
import {describe, expect, it} from 'vitest'
import {CONVERSIONS} from '../resources'
import {resolveProduction} from '../resolve-production'
describe('resolveProduction', () => {
  it('should let executable work use inputs that a blocked conversion cannot consume', () => {
    const result = resolveProduction({energy: 4, metal: 3}, [
      {conversion: CONVERSIONS.cultivate, id: 'farm', work: 1},
      {conversion: CONVERSIONS.smelt, id: 'foundry', work: 1},
    ])
    expect(result.inventory).toMatchObject({alloy: 2, energy: 0, food: 0, metal: 0})
  })
  it('should divide scarce inputs proportionally and independently of request ordering', () => {
    const requests = [
      {conversion: CONVERSIONS.smelt, id: 'a', work: 1},
      {conversion: CONVERSIONS.smelt, id: 'b', work: 3},
    ]
    const first = resolveProduction({energy: 12, metal: 6}, requests)
    const reversed = resolveProduction({energy: 12, metal: 6}, requests.toReversed())
    expect(first.inventory).toMatchObject({alloy: 4, energy: 4, metal: 0})
    expect(first.flows.map((flow) => flow.work)).toEqual([0.5, 1.5])
    expect(reversed.inventory).toEqual(first.inventory)
  })
  it('should require source processing and never use same-phase output to bypass the next input', () => {
    const result = resolveProduction({energy: 10, 'metal-ore': 4}, [
      {conversion: CONVERSIONS.mine, id: 'mine', work: 1},
      {conversion: CONVERSIONS.smelt, id: 'foundry', work: 1},
    ])
    expect(result.inventory).toMatchObject({alloy: 0, metal: 4, 'metal-ore': 0})
    expect(result.flows.find((flow) => flow.id === 'foundry')?.work).toBe(0)
  })
  it('should preserve all resources for an unstaffed facility and bound every output by its inputs', () => {
    const result = resolveProduction({energy: 0, metal: 2}, [
      {conversion: CONVERSIONS.smelt, id: 'a', work: 1},
    ])
    expect(result.inventory).toMatchObject({alloy: 0, energy: 0, metal: 2})
    expect(
      resolveProduction({energy: 3, metal: 2}, [{conversion: CONVERSIONS.smelt, id: 'a', work: 0}])
        .inventory,
    ).toMatchObject({alloy: 0, energy: 3, metal: 2})
  })
})
