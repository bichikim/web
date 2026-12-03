/** @vitest-environment node */
import {describe, expect, it} from 'vitest'
import {recoverConsumption} from '../recover-consumption'
describe('recoverConsumption', () => {
  it('should return only the consumed fraction as source material without discounting the meal', () => {
    expect(recoverConsumption({food: 8}, 0.25)).toEqual({'food-source': 2})
    expect(recoverConsumption({food: 8}, 4)).toEqual({'food-source': 8})
    expect(recoverConsumption({food: 8}, 0)).toEqual({'food-source': 0})
  })
})
