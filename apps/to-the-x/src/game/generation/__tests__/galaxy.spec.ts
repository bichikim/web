import {describe, expect, it} from 'vitest'
import {galaxyCatalog, systemDistance} from '../galaxy'

describe('galaxyCatalog', () => {
  it.each(['spiral', 'barred', 'elliptical', 'irregular'] as const)(
    'should use one light-year distance with a typical nearby separation of several light-years in %s',
    (galaxy) => {
      const world = {galaxy, seed: 731}
      const catalog = galaxyCatalog(world)
      const gaps = catalog.systems
        .filter((_, index) => index % 2048 === 0)
        .map((marker) => {
          const neighbor = catalog.nearest(marker.x * 700, marker.y * 420, undefined, marker.id)!
          const distance = systemDistance(world, marker.id, neighbor.id)
          expect(distance).toBeCloseTo(
            Math.hypot((marker.x - neighbor.x) * 700, (marker.y - neighbor.y) * 420) *
              catalog.lightYearsPerUnit,
          )
          return distance
        })
        .sort((left, right) => left - right)
      expect(gaps[16]).toBeGreaterThan(2)
      expect(gaps[16]).toBeLessThan(8)
      expect(systemDistance(world, 's-0', 's-0')).toBe(0)
      expect(systemDistance(world, 's-0', 'missing')).toBe(Infinity)
    },
  )
  it.each(['spiral', 'barred', 'elliptical', 'irregular'] as const)(
    'should separate cached %s coordinates from the legacy layout without creating star details',
    (galaxy) => {
      const world = {galaxy, seed: 731}
      const first = galaxyCatalog(world)
      expect(first.systems).toHaveLength(65536)
      expect(galaxyCatalog(world)).toBe(first)
      expect(first.systems[0]).not.toEqual(galaxyCatalog({galaxy: 'legacy', seed: 731}).systems[0])
      expect(first.systems[0]).not.toHaveProperty('mass')
      const marker = first.systems[30000]
      expect(first.nearest(marker.x * 700, marker.y * 420)?.id).toBe(marker.id)
    },
  )
  it('should reproduce all coordinates without generating stellar physics or planets', () => {
    const first = galaxyCatalog({galaxy: 'legacy', seed: 731})
    expect(first.systems).toHaveLength(65536)
    expect(new Set(first.systems.map((system) => system.id)).size).toBe(65536)
    expect(galaxyCatalog({galaxy: 'legacy', seed: 731}).systems).toEqual(first.systems)
    expect(galaxyCatalog({galaxy: 'legacy', seed: 732}).systems).not.toEqual(first.systems)
    expect(
      first.systems.every(
        (system) => system.x >= 0 && system.x <= 1 && system.y >= 0 && system.y <= 1,
      ),
    ).toBe(true)
    expect(first.systems[10]).not.toHaveProperty('planets')
    expect(first.systems[10]).not.toHaveProperty('mass')
  })

  it('should find the same nearest star through its spatial index and exclude out of reach points', () => {
    const catalog = galaxyCatalog({galaxy: 'legacy', seed: 17})
    for (const system of catalog.systems.filter((_, index) => index % 137 === 0)) {
      expect(catalog.nearest(system.x * 700, system.y * 420)?.id).toBe(system.id)
      expect(catalog.byId.get(system.id)).toEqual(system)
    }
    expect(catalog.nearest(-100, -100, 2)).toBeUndefined()
  })
})
