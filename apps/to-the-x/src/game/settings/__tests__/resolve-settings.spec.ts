import {describe, expect, it} from 'vitest'
import {resolveSettings} from '../resolve-settings'
describe('resolveSettings', () => {
  it('should preserve omitted defaults and replace an explicit level table without mutating the input', () => {
    const patch = {balance: {initialPopulation: 250}, facilities: {farm: {levels: [1, 2.5, 4]}}}
    const result = resolveSettings(patch)
    expect(result.ok).toBe(true)
    if (!result.ok) {
      return
    }
    expect(result.settings.facilities.farm.levels).toEqual([1, 2.5, 4])
    expect(result.settings.facilities.mine.levels).toEqual([1, 2, 3])
    expect(result.settings.balance.initialPopulation).toBe(250)
    expect(Object.isFrozen(result.settings.facilities.farm.levels)).toBe(true)
    expect(Object.isFrozen(patch.facilities.farm.levels)).toBe(false)
    const next = resolveSettings()
    expect(next.ok && next.settings.facilities.farm.levels).toEqual([1, 2, 3])
  })
  it.each([
    {schemaVersion: 2},
    {balance: {unknown: 1}},
    {balance: {lifeEnergyPopulation: 0}},
    {balance: {warpCriticalChance: 2}},
    {development: {supplyGrowth: 0.5}},
    {conversions: {recycle: {outputs: {'food-source': 2}}}},
    {initial: {mothership: {crafts: {scout: 1}}}},
    {modules: {solar: {cost: {metla: 10}}}},
    {facilities: {farm: {recipe: 'missing'}}},
    {facilities: {farm: {levels: [1]}}},
    {facilities: {farm: {levels: null}}},
    {initial: {home: {crew: 10000}}},
    {generation: {exploration: {chanceSpread: 0.9, minimumChance: 0.9}}},
  ])('should reject invalid or contradictory overrides: %j', (patch) => {
    const result = resolveSettings(patch)
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.issues.length).toBeGreaterThan(0)
    }
  })
})
