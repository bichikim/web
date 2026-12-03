/* eslint-disable no-magic-numbers -- Model coefficients and physical unit conversions are documented in formation.md. */
import type {Star} from '../types'
import {createFormationRandom} from './formation-random'
import {sampleNormal} from './sample-normal'
import {binaryStability} from './binary-stability'

export const DISK_MODEL = {
  characteristicRadius: 30,
  gasLifetime: 3,
  gasScatter: 0.25,
  iceEnhancement: 4.2,
  innerMagnetosphere: 0.02,
  outerRadiusRatio: 4,
  radiusScatter: 0.35,
  solidFraction: 0.014,
  sublimationRadius: 0.07,
  surfaceExponent: 1.5,
} as const
const EARTH_PER_AU = 26.686
export interface ProtoplanetaryDisk {
  readonly inner: number
  readonly outer: number
  readonly radius: number
  readonly gas: number
  readonly solids: number
  readonly gasLifetime: number
  readonly snowLine: number
  readonly normalization: number
  readonly mass: number
  readonly luminosity: number
  readonly lifetime: number
}
const integral = (radius: number, inner: number, outer: number) =>
  Math.exp(-Math.sqrt(inner / radius)) - Math.exp(-Math.sqrt(outer / radius))
const weightedMass = (
  disk: Pick<ProtoplanetaryDisk, 'radius' | 'snowLine'>,
  inner: number,
  outer: number,
) => {
  if (outer <= inner) {
    return 0
  }
  const warm =
    inner < disk.snowLine ? integral(disk.radius, inner, Math.min(outer, disk.snowLine)) : 0
  const cold =
    outer > disk.snowLine ? integral(disk.radius, Math.max(inner, disk.snowLine), outer) : 0
  return warm + DISK_MODEL.iceEnhancement * cold
}
/** Tapered surface density, normalized so adding radial intervals never creates solid mass. */
export const createDisk = (
  seed: number,
  star: Star,
  architecture: 'auto' | 'circumstellar' = 'auto',
): ProtoplanetaryDisk => {
  const random = createFormationRandom(seed, `disk:${star.system}`)
  const radius =
    DISK_MODEL.characteristicRadius *
    Math.sqrt(star.mass) *
    10 ** (DISK_MODEL.radiusScatter * sampleNormal(random))
  const gasLifetime = DISK_MODEL.gasLifetime * 10 ** (DISK_MODEL.gasScatter * sampleNormal(random))
  const inner = Math.max(
    DISK_MODEL.innerMagnetosphere,
    DISK_MODEL.sublimationRadius * Math.sqrt(star.luminosity),
  )
  const bounds = binaryStability(
    star,
    {inner, outer: Math.max(inner, radius * DISK_MODEL.outerRadiusRatio)},
    architecture,
  )
  const solids = star.diskMass * DISK_MODEL.solidFraction * 10 ** star.metallicity
  const snowLine = 2.7 * Math.sqrt(bounds.luminosity)
  const original = weightedMass({radius, snowLine}, inner, radius * DISK_MODEL.outerRadiusRatio)
  const normalization = weightedMass({radius, snowLine}, bounds.inner, bounds.outer)
  const retained = original > 0 ? normalization / original : 0
  return {
    ...bounds,
    gas: Math.max(0, star.diskMass - solids) * retained,
    gasLifetime,
    normalization,
    radius,
    snowLine,
    solids: solids * retained,
  }
}
export const diskSolids = (disk: ProtoplanetaryDisk, inner: number, outer: number): number =>
  disk.normalization <= 0
    ? 0
    : (disk.solids * weightedMass(disk, Math.max(inner, disk.inner), Math.min(outer, disk.outer))) /
      disk.normalization

export const diskGas = (disk: ProtoplanetaryDisk, inner: number, outer: number): number => {
  const start = Math.max(inner, disk.inner)
  const end = Math.min(outer, disk.outer)
  const total = integral(disk.radius, disk.inner, disk.outer)
  return end <= start || total <= 0 ? 0 : (disk.gas * integral(disk.radius, start, end)) / total
}
export const gasDensity = (disk: ProtoplanetaryDisk, orbit: number): number => {
  const normalization = integral(disk.radius, disk.inner, disk.outer)
  if (orbit < disk.inner || orbit > disk.outer || normalization <= 0) {
    return 0
  }
  return (
    (((disk.gas / normalization) * (2 - DISK_MODEL.surfaceExponent)) /
      (2 * Math.PI * disk.radius ** 2)) *
    (orbit / disk.radius) ** -DISK_MODEL.surfaceExponent *
    Math.exp(-Math.sqrt(orbit / disk.radius)) *
    EARTH_PER_AU
  )
}
/** g/cm², using Earth masses and AU internally. */
export const solidDensity = (disk: ProtoplanetaryDisk, orbit: number): number => {
  if (orbit < disk.inner || orbit > disk.outer || disk.normalization <= 0) {
    return 0
  }
  const density =
    (((disk.solids / disk.normalization) * (2 - DISK_MODEL.surfaceExponent)) /
      (2 * Math.PI * disk.radius ** 2)) *
    (orbit / disk.radius) ** -DISK_MODEL.surfaceExponent *
    Math.exp(-Math.sqrt(orbit / disk.radius))
  return density * EARTH_PER_AU * (orbit >= disk.snowLine ? DISK_MODEL.iceEnhancement : 1)
}
