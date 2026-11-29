/** @vitest-environment node */
import {describe, expect, it} from 'vitest'
import {createGame} from '../../game/create'
import {createBuildings} from '../../game/facilities'
import {facilityDetails} from '../facility-details'

describe('facilityDetails', () => {
  it('should show advanced consumable demand and power from the same facility rules', () => {
    const detail = facilityDetails({kind: 'farm', level: 3})
    expect(detail.operation).toContainEqual({label: '필요 전력', value: '0.45/일'})
    expect(detail.operation).toContainEqual({label: '소모품 투입', value: '-0.01/일'})
    expect(
      facilityDetails({kind: 'farm', level: 1}).operation.some(
        (row) => row.label === '소모품 투입',
      ),
    ).toBe(false)
  })
  it('should show the actual farm recipe and construction cost from the game definitions', () => {
    const detail = facilityDetails({kind: 'farm', level: 1})
    expect(detail.name).toBe('식량 생산 시설')
    expect(detail.output).toContainEqual({label: '식량 생산', value: '+0.167/일'})
    expect(detail.operation).toContainEqual({label: '필요 전력', value: '0.067/일'})
    expect(detail.construction).toContainEqual({label: '건설 금속', value: '15'})
    expect(detail.construction).toContainEqual({label: '건설 식량', value: '5'})
  })
  it('should distinguish nominal farm production from the installed building share of the regeneration limit', () => {
    const home = createGame({cause: 'flare', seed: 731}).planets[0]
    const planet = {
      ...home,
      buildings: createBuildings(home.id, {farm: 2, generator: 6}),
      regeneration: 6,
    }
    const building = planet.buildings.find((entry) => entry.kind === 'farm')!
    const detail = facilityDetails({building, kind: 'farm', planet})
    expect(detail.output).toContainEqual({label: '식량 생산', value: '+0.167/일'})
    expect(detail.output).toContainEqual({label: '현재 생산', value: '+0.1/일'})
    const stopped = {...building, enabled: false}
    const paused = {
      ...planet,
      buildings: planet.buildings.map((entry) => (entry.id === building.id ? stopped : entry)),
    }
    expect(
      facilityDetails({building: stopped, kind: 'farm', planet: paused}).output,
    ).toContainEqual({label: '현재 생산', value: '+0/일'})
  })
  it('should include the local technology effect and an exhausted resource state', () => {
    const home = createGame({cause: 'flare', seed: 731}).planets[0]
    const building = {...home.buildings.find((entry) => entry.kind === 'farm')!, level: 2}
    const planet = {
      ...home,
      buildings: home.buildings.map((entry) => (entry.id === building.id ? building : entry)),
      deposits: {...home.deposits, food: 0},
      upgrades: ['cultivation' as const],
    }
    const detail = facilityDetails({building, kind: 'farm', planet})
    expect(detail.output).toContainEqual({label: '식량 생산', value: '+0.467/일'})
    expect(detail.output).toContainEqual({label: '현재 생산', value: '+0/일'})
    expect(detail.output).toContainEqual({label: '식량원 투입', value: '-0/일'})
  })
  it('should share limited food production between food production facilities', () => {
    const planet = {...createGame({cause: 'flare', seed: 731}).planets[0], regeneration: 6}
    const [farm, otherFarm] = planet.buildings.filter((entry) => entry.kind === 'farm')
    expect(facilityDetails({building: farm, kind: 'farm', planet}).output).toContainEqual({
      label: '현재 생산',
      value: '+0.1/일',
    })
    expect(facilityDetails({building: otherFarm, kind: 'farm', planet}).output).toContainEqual({
      label: '현재 생산',
      value: '+0.1/일',
    })
  })
})
