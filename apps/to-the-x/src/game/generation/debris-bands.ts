/* eslint-disable no-magic-numbers -- Model coefficients and physical unit conversions are documented in formation.md. */
import type {BeltOrbit, Planet, Star} from '../types'
import {createDisk, diskSolids, type ProtoplanetaryDisk} from './protoplanetary-disk'
import {createRandom} from './random'
export const DEBRIS_MODEL = {
  chaoticCoefficient: 1.3,
  chaoticExponent: 2 / 7,
  density: 3,
  earthsPerSun: 332946,
  largestDiameter: 10000000,
  minimumMass: 0.0003,
  planetesimalFraction: 0.1,
  seedMass: 0.002,
  surfaceConversion: 26.686,
  yearsPerMyr: 1000000,
} as const
export interface DebrisSupply {
  /** Solid material left after planets and major moons, in Earth masses. */
  readonly remainingSolids: number
  /** Precomputed host disk, read without mutation. */
  readonly disk: ProtoplanetaryDisk
}
const availableBands = (
  disk: ProtoplanetaryDisk,
  planets: readonly Planet[],
): readonly BeltOrbit[] => {
  const cleared = planets
    .filter((planet) => planet.formation !== null && planet.satellite === undefined)
    .map((planet) => {
      const orbit = planet.formation!
      const width =
        orbit.orbit *
        DEBRIS_MODEL.chaoticCoefficient *
        (orbit.mass / (disk.mass * DEBRIS_MODEL.earthsPerSun)) ** DEBRIS_MODEL.chaoticExponent
      return {
        inner: orbit.orbit * (1 - orbit.eccentricity) - width,
        outer: orbit.orbit * (1 + orbit.eccentricity) + width,
      }
    })
    .sort((left, right) => left.inner - right.inner)
  let cursor = disk.inner
  const bands: BeltOrbit[] = []
  for (const region of cleared) {
    const end = Math.min(disk.outer, region.inner)
    if (end > cursor) {
      bands.push({inner: cursor, outer: end})
    }
    cursor = Math.min(disk.outer, Math.max(cursor, region.outer))
  }
  if (cursor < disk.outer) {
    bands.push({inner: cursor, outer: disk.outer})
  }
  return bands
}
/** Optical-depth collision time for a single-size planetesimal approximation, then M(t)=M0/(1+t/tc). */
const survivingMass = (initial: number, band: BeltOrbit, disk: ProtoplanetaryDisk, age: number) => {
  const orbit = Math.sqrt(band.inner * band.outer)
  const area = Math.PI * (band.outer ** 2 - band.inner ** 2)
  const surface = (initial / area) * DEBRIS_MODEL.surfaceConversion
  const depth = (3 * surface) / (2 * DEBRIS_MODEL.density * DEBRIS_MODEL.largestDiameter)
  const period = Math.sqrt(orbit ** 3 / disk.mass)
  const collision = period / (4 * Math.PI * depth) / DEBRIS_MODEL.yearsPerMyr
  return initial / (1 + (age * 1000) / collision)
}
/** Resolves clearing and erosion from the explicit unspent solid budget in Earth masses. */
export const generateDebrisBands = (
  seed: number,
  star: Star,
  bodies: readonly Planet[],
  supply: number | DebrisSupply,
): readonly BeltOrbit[] => {
  const disk = typeof supply === 'number' ? createDisk(seed, star) : supply.disk
  const remainingSolids = typeof supply === 'number' ? supply : supply.remainingSolids
  const remaining = Math.max(0, Math.min(disk.solids, remainingSolids))
  if (remaining === 0 || disk.normalization <= 0) {
    return []
  }
  return availableBands(disk, bodies).flatMap((band, index) => {
    const fraction = diskSolids(disk, band.inner, band.outer) / disk.solids
    const initial = remaining * fraction * DEBRIS_MODEL.planetesimalFraction
    const draw = createRandom(seed, `debris:${star.system}:${index}`)()
    const mass = survivingMass(initial, band, disk, star.age)
    return mass >= DEBRIS_MODEL.minimumMass && draw < -Math.expm1(-mass / DEBRIS_MODEL.seedMass)
      ? [{...band, mass}]
      : []
  })
}
