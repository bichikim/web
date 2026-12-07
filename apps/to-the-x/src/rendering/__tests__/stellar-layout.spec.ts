import {describe, expect, it} from 'vitest'
import {layoutPlanets, SYSTEM_CENTER} from '../../game/generation/layout'
import {SYSTEM_DISPLAY} from '../system-layout'
import {stellarLayout} from '../stellar-layout'
import {createGame} from '../../game/create'
import {copyGame} from '../../game/state'
const initial = createGame({cause: 'flare', seed: 731})
describe('stellarLayout', () => {
  it('should keep all three stars inside the shared innermost orbit around their mass centre', () => {
    const state = copyGame(initial)
    const star = state.stars[0]
    star.planetaryOrbit = 'circumtriple'
    star.companions = [
      {
        age: 1,
        eccentricity: 0.1,
        id: `star:${star.system}:1`,
        lifetime: 10,
        luminosity: 0.1,
        mass: 0.2,
        name: '안쪽',
        orbit: 0.05,
        spectral: 'M',
        temperature: 3000,
      },
      {
        age: 1,
        eccentricity: 0.1,
        id: `star:${star.system}:2`,
        lifetime: 10,
        luminosity: 0.1,
        mass: 0.1,
        name: '바깥쪽',
        orbit: 1,
        spectral: 'M',
        temperature: 3000,
      },
    ]
    const glyphs = stellarLayout(state, star.system)
    const first = Math.min(
      ...layoutPlanets(state.planets, SYSTEM_DISPLAY)
        .filter((body) => body.planet.belt === undefined && body.planet.satellite === undefined)
        .map((body) => body.distance - body.radius),
    )
    expect(glyphs).toHaveLength(3)
    expect(
      glyphs.reduce((sum, glyph) => sum + (glyph.x - SYSTEM_CENTER.x) * glyph.body.mass, 0),
    ).toBeCloseTo(0)
    for (const glyph of glyphs) {
      expect(
        Math.hypot(glyph.x - SYSTEM_CENTER.x, glyph.y - SYSTEM_CENTER.y) + glyph.radius,
      ).toBeLessThan(first)
    }
  })

  it('should centre circumprimary orbits on their star and keep the outer companion beyond the planet diagram', () => {
    const state = copyGame(initial)
    const star = state.stars[0]
    star.companions = [
      {
        age: 1,
        eccentricity: 0,
        id: `star:${star.system}:1`,
        lifetime: 10,
        luminosity: 1,
        mass: 0.5,
        name: '동반성',
        orbit: 1000,
        spectral: 'G',
        temperature: 5000,
      },
    ]
    state.planets.forEach((planet) => {
      if (planet.formation !== null) {
        planet.formation.hostMass = star.mass
      }
    })
    const [primary, companion] = stellarLayout(state, star.system)
    expect(primary.x).toBe(SYSTEM_CENTER.x)
    const positions = layoutPlanets(state.planets, SYSTEM_DISPLAY)
    const outer = Math.max(...positions.map((position) => position.distance + position.radius))
    expect(companion.x - primary.x - companion.radius).toBeGreaterThan(outer)
    expect(companion.orbit).toBeUndefined()
  })
  it('should preserve the inner-pair barycentre for circumbinary orbits', () => {
    const state = copyGame(initial)
    const star = state.stars[0]
    star.companions = [
      {
        age: 1,
        eccentricity: 0.3,
        id: `star:${star.system}:1`,
        lifetime: 10,
        luminosity: 1,
        mass: 0.5,
        name: '동반성',
        orbit: 0.1,
        spectral: 'G',
        temperature: 5000,
      },
    ]
    state.planets[0].formation!.hostMass = star.mass + 0.5
    const [primary, companion] = stellarLayout(state, star.system)
    expect(
      (primary.x - SYSTEM_CENTER.x) * star.mass + (companion.x - SYSTEM_CENTER.x) * 0.5,
    ).toBeCloseTo(0, 8)
    expect(
      (primary.y - SYSTEM_CENTER.y) * star.mass + (companion.y - SYSTEM_CENTER.y) * 0.5,
    ).toBeCloseTo(0, 8)
    const firstOrbit = Math.min(
      ...layoutPlanets(state.planets, SYSTEM_DISPLAY)
        .filter(
          (position) =>
            position.planet.satellite === undefined && position.planet.belt === undefined,
        )
        .map((position) => position.distance),
    )
    for (const glyph of [primary, companion]) {
      expect(glyph.orbit).toBeDefined()
      expect(Math.abs(glyph.x - SYSTEM_CENTER.x) + glyph.radius).toBeLessThan(firstOrbit)
      const orbit = glyph.orbit!
      const rotation = orbit.rotation!
      const focalDistance = Math.sqrt(orbit.semiMajor ** 2 - orbit.semiMinor ** 2)
      expect(orbit.x + Math.cos(rotation) * focalDistance).toBeCloseTo(SYSTEM_CENTER.x, 8)
      expect(orbit.y + Math.sin(rotation) * focalDistance).toBeCloseTo(SYSTEM_CENTER.y, 8)
      const x = glyph.x - orbit.x
      const y = glyph.y - orbit.y
      const major = (x * Math.cos(rotation) + y * Math.sin(rotation)) / orbit.semiMajor
      const minor = (-x * Math.sin(rotation) + y * Math.cos(rotation)) / orbit.semiMinor
      expect(major ** 2 + minor ** 2).toBeCloseTo(1, 8)
    }
    expect(primary.orbit!.semiMajor / companion.orbit!.semiMajor).toBeCloseTo(0.5 / star.mass)
  })
})

it('should retain a companion outside planetary orbits for an eccentric wide pair', () => {
  const state = copyGame(initial)
  const star = state.stars[0]
  star.companions = [
    {
      age: 1,
      eccentricity: 0.7,
      id: `star:${star.system}:1`,
      lifetime: 10,
      luminosity: 1,
      mass: 0.5,
      name: '동반성',
      orbit: 1000,
      spectral: 'G',
      temperature: 5000,
    },
  ]
  state.planets.forEach((planet) => {
    if (planet.formation !== null) {
      planet.formation.hostMass = star.mass
    }
  })
  const [primary, companion] = stellarLayout(state, star.system)
  const envelope = Math.max(
    ...layoutPlanets(state.planets, SYSTEM_DISPLAY).map(
      (position) => position.distance + position.radius,
    ),
  )
  expect(companion.orbit).toBeUndefined()
  expect(companion.x - primary.x - companion.radius).toBeGreaterThan(envelope)
  const circular = copyGame(state)
  circular.stars[0].companions![0].eccentricity = 0
  expect(companion.x).toBeGreaterThan(stellarLayout(circular, star.system)[1].x)
})
