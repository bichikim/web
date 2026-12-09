import {describe, expect, it} from 'vitest'
import {layoutPlanets} from '../layout'
import {generateSystem} from '../universe'
import type {Planet} from '../../types'

const moonFamily = (): readonly Planet[] => {
  const template = generateSystem(731, 's-gr').planets.find((planet) => planet.formation !== null)!
  const parent: Planet = {
    ...template,
    formation: {...template.formation!, orbit: 5.2},
    id: 'parent',
    radius: 12,
    satellite: undefined,
  }
  const neighbor: Planet = {...parent, formation: {...parent.formation!, orbit: 1}, id: 'neighbor'}
  const moons = [0.0034, 0.0158].map(
    (orbit, index): Planet => ({
      ...parent,
      id: `moon-${index}`,
      radius: index === 0 ? 5 : 3,
      satellite: {eccentricity: 0, orbit, origin: 'regular', parent: parent.id, period: orbit},
    }),
  )
  return layoutPlanets([parent, neighbor, ...moons]).map(({planet, x, y}) => ({...planet, x, y}))
}

describe('layoutPlanets', () => {
  it('should preserve distinct belt radii and clear the neighboring planetary markers in the display', () => {
    const template = generateSystem(731, 's-gr').planets.find(
      (planet) => planet.formation !== null,
    )!
    const planets = [1, 4].map((orbit, index) => ({
      ...template,
      formation: {...template.formation!, orbit},
      id: `body-${index}`,
      radius: 17,
      satellite: undefined,
    }))
    const belts = [0.2, 0.5, 1.3, 3, 6, 20].map((orbit, index) => ({
      ...template,
      belt: {inner: orbit * 0.9, mass: 0.001, outer: orbit / 0.9},
      formation: null,
      id: `belt-${index}`,
      radius: 0,
      satellite: undefined,
    }))
    const source = [...planets, ...belts]
    const before = structuredClone(source)
    const positions = layoutPlanets(source, {
      fitBelts: true,
      innerDistance: 224,
      orbitalSpacing: 10,
    })
    const bands = positions.filter(({planet}) => planet.belt !== undefined)
    expect(bands.map((band) => band.distance)).toEqual(
      bands.map((band) => band.distance).toSorted((a, b) => a - b),
    )
    expect(new Set(bands.map((band) => band.distance)).size).toBe(belts.length)
    for (const band of bands) {
      for (const body of positions.filter(({planet}) => planet.belt === undefined)) {
        expect(Math.abs(body.distance - band.distance)).toBeGreaterThan(body.radius + 4)
      }
    }
    expect(source).toEqual(before)
    expect(layoutPlanets(source).filter(({planet}) => planet.belt === undefined)).toEqual(
      layoutPlanets(planets),
    )
  })
  it('should reflect uneven physical orbital gaps while keeping the chart compact', () => {
    const template = generateSystem(731, 's-gr').planets.find(
      (planet) => planet.formation !== null,
    )!
    const planets = [0.39, 0.72, 1, 1.52, 5.2, 9.58, 19.2, 30].map((orbit, index) => ({
      ...template,
      belt: undefined,
      formation: {...template.formation!, orbit},
      id: `planet-${index}`,
      satellite: undefined,
    }))
    const positions = layoutPlanets(planets)
    const gaps = positions
      .slice(1)
      .map((position, index) => position.distance - positions[index].distance)
    expect(Math.max(...gaps)).toBeGreaterThan(Math.min(...gaps) * 1.6)
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(7)
    expect(positions.at(-1)!.distance).toBeLessThanOrEqual(170)
    expect(positions.map(({planet}) => planet.id)).toEqual(planets.map((planet) => planet.id))
  })
  it('should expand only interplanetary spacing without scaling satellite orbits or changing saved data', () => {
    const {planets} = generateSystem(731, 's-gr')
    const before = structuredClone(planets)
    const normal = layoutPlanets(planets)
    const expanded = layoutPlanets(planets, {orbitalSpacing: 2.5})
    const parents = normal.filter(
      ({planet}) => planet.belt === undefined && planet.satellite === undefined,
    )
    for (const [index, parent] of parents.entries()) {
      if (index > 0) {
        const gap = parent.distance - parents[index - 1].distance
        const outer = expanded.find(({planet}) => planet.id === parent.planet.id)!
        const inner = expanded.find(({planet}) => planet.id === parents[index - 1].planet.id)!
        expect(outer.distance - inner.distance).toBeCloseTo(gap * 2.5)
      }
    }
    for (const moon of normal.filter(({planet}) => planet.satellite !== undefined)) {
      const shown = expanded.find(({planet}) => planet.id === moon.planet.id)!
      expect(shown.distance).toBe(moon.distance)
      const parent = expanded.find(({planet}) => planet.id === moon.planet.satellite!.parent)!
      expect(shown.center).toEqual({x: parent.x, y: parent.y})
    }
    expect(planets).toEqual(before)
  })
  it('should keep every lunar orbit and its marker inside the neighboring planetary orbit boundaries', () => {
    const {planets} = generateSystem(731, 's-gr')
    const positions = layoutPlanets(planets, {fitSatellites: true, orbitalSpacing: 2.5})
    const unscaled = layoutPlanets(planets, {orbitalSpacing: 2.5})
    const moons = positions.filter(({planet}) => planet.satellite !== undefined)
    expect(moons.length).toBeGreaterThan(0)
    expect(
      positions
        .filter(({planet}) => planet.satellite === undefined)
        .map(({x, y, distance}) => ({distance, x, y})),
    ).toEqual(
      unscaled
        .filter(({planet}) => planet.satellite === undefined)
        .map(({x, y, distance}) => ({distance, x, y})),
    )
    for (const moon of moons) {
      const parent = positions.find(({planet}) => planet.id === moon.planet.satellite!.parent)!
      expect(moon.distance).toBeLessThan(
        unscaled.find(({planet}) => planet.id === moon.planet.id)!.distance,
      )
      expect(moon.distance).toBeGreaterThan(parent.radius + moon.radius)
      for (const other of positions.filter(
        ({planet}) =>
          planet.belt === undefined &&
          planet.satellite === undefined &&
          planet.id !== parent.planet.id,
      )) {
        expect(Math.abs(other.distance - parent.distance)).toBeGreaterThan(
          moon.distance + moon.radius,
        )
      }
    }
  })
  it('should double the requested display distances while containing even widely separated moons', () => {
    const {planets} = generateSystem(731, 's-gr')
    const changed = planets.map((planet) =>
      planet.satellite === undefined
        ? planet
        : {
            ...planet,
            satellite: {...planet.satellite, orbit: planet.satellite.orbit * 1000},
          },
    )
    const before = layoutPlanets(changed, {fitSatellites: true, orbitalSpacing: 2.5})
    const after = layoutPlanets(changed, {
      fitSatellites: true,
      innerDistance: 112,
      orbitalSpacing: 5,
      satelliteSpacing: 2,
    })
    for (const body of after.filter(
      ({planet}) => planet.satellite === undefined && planet.belt === undefined,
    )) {
      expect(body.distance).toBeCloseTo(
        before.find(({planet}) => planet.id === body.planet.id)!.distance * 2,
      )
    }
    for (const moon of after.filter(({planet}) => planet.satellite !== undefined)) {
      const parent = after.find(({planet}) => planet.id === moon.planet.satellite!.parent)!
      for (const other of after.filter(
        ({planet}) =>
          planet.belt === undefined &&
          planet.satellite === undefined &&
          planet.id !== parent.planet.id,
      )) {
        expect(Math.abs(other.distance - parent.distance)).toBeGreaterThan(
          moon.distance + moon.radius,
        )
      }
    }
  })
  it('should retain the physical order of multiple moons rather than place larger inner moons farther away', () => {
    const planets = moonFamily()
    const positions = layoutPlanets(planets, {
      fitSatellites: true,
      innerDistance: 224,
      orbitalSpacing: 10,
      satelliteSpacing: 4 / 3,
    })
    const moons = positions
      .filter(({planet}) => planet.satellite?.parent === 'parent')
      .sort((left, right) => left.planet.satellite!.orbit - right.planet.satellite!.orbit)
    expect(moons.length).toBeGreaterThan(1)
    expect(moons[1].distance).toBeGreaterThan(moons[0].distance)
    for (const moon of moons) {
      const parent = positions.find(({planet}) => planet.id === moon.planet.satellite!.parent)!
      expect(moon.distance).toBeGreaterThan(parent.radius + moon.radius)
      for (const other of positions.filter(
        ({planet}) =>
          planet.belt === undefined &&
          planet.satellite === undefined &&
          planet.id !== parent.planet.id,
      )) {
        expect(Math.abs(other.distance - parent.distance)).toBeGreaterThan(
          moon.distance + moon.radius,
        )
      }
    }
  })
  it('should resize planetary and lunar distances independently', () => {
    const planets = moonFamily()
    const before = layoutPlanets(planets, {
      fitSatellites: true,
      innerDistance: 112,
      orbitalSpacing: 5,
      satelliteSpacing: 2,
    })
    const after = layoutPlanets(planets, {
      fitSatellites: true,
      innerDistance: 224,
      orbitalSpacing: 10,
      satelliteSpacing: 4 / 3,
    })
    for (const moon of after.filter(({planet}) => planet.satellite !== undefined)) {
      expect(moon.distance).toBeCloseTo(
        (before.find(({planet}) => planet.id === moon.planet.id)!.distance * 2) / 3,
      )
    }
  })
  it('should center satellite orbits on the parent without moving the parent layout', () => {
    const {planets} = generateSystem(731, 's-gr')
    const positions = layoutPlanets(planets)
    const parents = layoutPlanets(planets.filter((planet) => planet.satellite === undefined))
    expect(positions.filter(({planet}) => planet.satellite === undefined)).toEqual(parents)
    const moons = positions.filter(({planet}) => planet.satellite !== undefined)
    expect(moons.length).toBeGreaterThan(0)
    for (const moon of moons) {
      const parent = positions.find(({planet}) => planet.id === moon.planet.satellite!.parent)!
      expect(moon.center).toEqual({x: parent.x, y: parent.y})
      expect(Math.hypot(moon.x - parent.x, moon.y - parent.y)).toBeCloseTo(moon.distance)
      expect(moon.distance).toBeGreaterThan(parent.planet.radius + moon.planet.radius)
    }
  })
})
