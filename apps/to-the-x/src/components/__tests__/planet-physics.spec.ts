import {describe, expect, it} from 'vitest'
import {generateSystem} from '../../game/generation/universe'
import {planetPhysics} from '../planet-physics'

describe('planetPhysics', () => {
  it('should reuse existing readings and distinguish a small lunar orbit from the stellar orbit', () => {
    const moon = generateSystem(731, 's-gr').planets.find(
      (planet) => planet.satellite !== undefined,
    )!
    const rows = planetPhysics(moon)
    expect(rows.map((row) => row.label)).toEqual([
      '천체 유형',
      '궤도 거리',
      '공전 주기',
      '질량',
      '반지름',
      '평형 온도',
    ])
    expect(rows[0].value).toBe('위성')
    expect(rows[1].value).toBe(`${moon.satellite!.orbit.toPrecision(2)} AU`)
    expect(rows[1].value).not.toBe('0.00 AU')
    expect(rows[2].value).not.toBe(`${moon.formation!.period.toFixed(2)}년`)
  })
})
