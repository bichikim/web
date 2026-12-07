/** @vitest-environment node */
import {describe, expect, it} from 'vitest'
import {stellarLayout} from '../stellar-layout'
import {layoutPlanets, SYSTEM_CENTER} from '../layout'
import {generateSystem} from '../universe'
import {binaryStar} from './binary-star'
import type {Star} from '../../types'
const companion = {...binaryStar.companions![0], orbit: 0.05}
const binary: Star = {...binaryStar, companions: [companion]}
const triple: Star = {
  ...binary,
  companions: [companion, {...companion, id: 'star:binary:2', mass: 0.4, orbit: 1}],
  planetaryOrbit: 'circumtriple',
}
const planets = generateSystem(731, binary.system, binary).planets
const cases = [
  ['binary', binary],
  ['triple', triple],
  [
    'eccentric triple',
    {
      ...triple,
      companions: [
        {...companion, eccentricity: 0.8, mass: 0.08, orbit: 0.005},
        {...companion, eccentricity: 0.8, id: 'star:binary:2', mass: 0.08, orbit: 100},
      ],
      mass: 10,
    },
  ],
] as const
describe('stellarLayout', () => {
  it('should size shared stars by physical radius and keep a very small companion visible', () => {
    const star = {
      ...triple,
      companions: [
        {...companion, luminosity: 0.25, temperature: triple.temperature},
        {...triple.companions![1], luminosity: 0.001, temperature: triple.temperature},
      ],
    }
    const [primary, inner, outer] = stellarLayout(
      {planets, seed: 731, stars: [star]},
      star.system,
      {innerDistance: 224, orbitalSpacing: 10},
    )
    expect(inner.radius / primary.radius).toBeCloseTo(0.5)
    expect(outer.radius).toBeGreaterThan(primary.radius / 3)
    expect(outer.radius).toBeLessThan(inner.radius)
  })
  it('should keep the entire shared stellar group inside an inner debris band', () => {
    const star = triple
    const template = planets[0]
    const band = {
      ...template,
      belt: {inner: 0.1, mass: 0.001, outer: 0.2},
      formation: null,
      id: 'inner-belt',
      radius: 0,
      satellite: undefined,
    }
    const options = {fitBelts: true, innerDistance: 224, orbitalSpacing: 10}
    const bodies = [...planets, band]
    const orbit = layoutPlanets(bodies, options).find(({planet}) => planet.id === band.id)!
    const glyphs = stellarLayout({planets: bodies, seed: 731, stars: [star]}, star.system, options)
    for (const glyph of glyphs) {
      expect(
        Math.hypot(glyph.x - SYSTEM_CENTER.x, glyph.y - SYSTEM_CENTER.y) + glyph.radius + 6,
      ).toBeLessThan(orbit.distance - 4)
    }
  })
  it.each(cases)(
    'should reproduce seeded phases while allowing different orientations: %s',
    (_, star) => {
      const world = {planets, seed: 731, stars: [star]}
      const original = structuredClone(world)
      const glyphs = stellarLayout(world, star.system)
      expect(stellarLayout(world, star.system)).toEqual(glyphs)
      expect(stellarLayout({...world, seed: 732}, star.system)).not.toEqual(glyphs)
      expect(new Set(glyphs.map((glyph) => glyph.y)).size).toBeGreaterThan(1)
      expect(world).toEqual(original)
    },
  )
  it.each(cases)(
    'should preserve both mass-centre axes, clear glyphs and the inner planet boundary: %s',
    (_, star) => {
      for (const seed of Array.from({length: 32}, (_, index) => index)) {
        for (const options of [{}, {innerDistance: 224, orbitalSpacing: 10}]) {
          const glyphs = stellarLayout({planets, seed, stars: [star]}, star.system, options)
          const boundary = Math.min(
            ...layoutPlanets(planets, options)
              .filter(
                (body) => body.planet.belt === undefined && body.planet.satellite === undefined,
              )
              .map((body) => body.distance - body.radius),
          )
          for (const axis of ['x', 'y'] as const) {
            expect(
              glyphs.reduce(
                (sum, glyph) => sum + (glyph[axis] - SYSTEM_CENTER[axis]) * glyph.body.mass,
                0,
              ),
            ).toBeCloseTo(0, 8)
          }
          for (const [index, glyph] of glyphs.entries()) {
            expect(
              Math.hypot(glyph.x - SYSTEM_CENTER.x, glyph.y - SYSTEM_CENTER.y) + glyph.radius,
            ).toBeLessThan(boundary)
            for (const other of glyphs.slice(index + 1)) {
              expect(Math.hypot(glyph.x - other.x, glyph.y - other.y)).toBeGreaterThan(
                glyph.radius + other.radius + (options.innerDistance === undefined ? 0 : 12),
              )
            }
          }
          if (glyphs.length === 3) {
            const [first, second, third] = glyphs
            const area =
              (second.x - first.x) * (third.y - first.y) -
              (second.y - first.y) * (third.x - first.x)
            expect(Math.abs(area)).toBeGreaterThan(0.001)
          }
        }
      }
    },
  )
})
