/* eslint-disable no-magic-numbers -- Disk aspect ratio and physical units: formation.md. */
import {gasDensity, type ProtoplanetaryDisk} from './protoplanetary-disk'

export const YEARS_PER_MYR = 1000000
const MODEL = {
  earthsPerSun: 332946,
  gasSurfaceConversion: 26.686,
  heightAtEarth: 0.033,
} as const

export interface DiskInteraction {
  /** Gas surface density in g/cm². */
  readonly density: number
  /** Dimensionless disk aspect ratio H/a. */
  readonly height: number
  /** Central stellar mass in Earth masses. */
  readonly stellarMass: number
  /** Local gas mass scale Σa² in Earth masses. */
  readonly localMass: number
  /** Keplerian orbital period in years. */
  readonly period: number
  /** Keplerian angular frequency in radians per Myr. */
  readonly omega: number
}

/** Calculates local gas density and orbital geometry at a positive radius in AU. */
export const diskInteraction = (disk: ProtoplanetaryDisk, orbit: number): DiskInteraction => {
  const density = gasDensity(disk, orbit)
  const height =
    (MODEL.heightAtEarth * orbit ** 0.25 * disk.luminosity ** 0.125) / Math.sqrt(disk.mass)
  const stellarMass = disk.mass * MODEL.earthsPerSun
  const localMass = (density * orbit ** 2) / MODEL.gasSurfaceConversion
  const period = Math.sqrt(orbit ** 3 / disk.mass)
  const omega = (2 * Math.PI * YEARS_PER_MYR) / period
  return {density, height, localMass, omega, period, stellarMass}
}
