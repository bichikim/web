/** @vitest-environment node */
import {describe, expect, it} from 'vitest'
import {transferPopulation} from '../transfer-population'
describe('transferPopulation', () => {
  it('should transport existing professions without converting ordinary population into crew', () => {
    const result = transferPopulation(
      {population: 100, professions: {crew: 10, researcher: 5, worker: 20}},
      60,
      [
        {amount: 30, profession: 'crew'},
        {amount: 20, profession: 'worker'},
        {amount: 5, profession: 'researcher'},
      ],
    )!
    expect(result.moved.population).toBe(60)
    expect(result.moved.professions.crew).toBe(10)
    expect(result.remaining.population).toBe(40)
    expect(result.moved.professions.worker + result.remaining.professions.worker).toBe(20)
  })
  it('should retain essential crew when selecting a colony population', () => {
    const result = transferPopulation(
      {population: 60, professions: {crew: 30, researcher: 5, worker: 20}},
      30,
      [
        {amount: 20, profession: 'worker'},
        {amount: 5, profession: 'researcher'},
      ],
      {crew: 29},
    )!
    expect(result.moved.professions).toEqual({crew: 0, researcher: 5, worker: 20})
    expect(result.remaining.professions.crew).toBe(30)
    expect(transferPopulation(result.remaining, 5, [], {crew: 29})).toBeNull()
  })
})
