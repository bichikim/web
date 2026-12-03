/* eslint-disable no-magic-numbers -- Physical units, Tanaka type-I scaling and approximation parameters: migration.md. */
import type {PlanetSeed} from './planet'
import {DISK_MODEL, type ProtoplanetaryDisk} from './protoplanetary-disk'
import {diskInteraction, YEARS_PER_MYR} from './disk-interaction'
import {GAS_ACCRETION_MODEL} from './gas-accretion'
export const GIANT_MIGRATION_MODEL = {rateScale: 0.05} as const
const MODEL = {
  earthRadiusAu: 0.000042635,
  rateScale: 0.01,
  solarRadiusAu: 0.00465047,
}

interface GiantMigrationTime {
  /** Remaining time after the envelope reaches core mass, in Myr. */
  readonly duration: number
  /** Current stellar age in Myr; omission integrates until disk dispersal. */
  readonly elapsedMyr?: number
}

/** Integrates inward migration over the supplied formation time window. */
export const migrateGiantOrbit = (
  planet: Pick<PlanetSeed, 'core' | 'gas' | 'orbit'>,
  disk: ProtoplanetaryDisk,
  interval: GiantMigrationTime,
  spinDays: number,
): number => {
  const {core, gas, orbit} = planet
  const {duration, elapsedMyr = disk.gasLifetime} = interval
  const {
    density,
    height,
    stellarMass: stellar,
    localMass: local,
    period,
  } = diskInteraction(disk, orbit)
  const elapsed = Math.min(disk.gasLifetime, elapsedMyr)
  if (duration <= 0 || density <= 0 || core <= 0 || gas <= core || elapsed <= 0) {
    return orbit
  }
  const mass = core + gas
  const timescale = (moving: number, torque = 3) => {
    const gap = (moving / stellar) ** 2 / (GAS_ACCRETION_MODEL.viscosity * height ** 5)
    return (
      ((stellar / moving) * (stellar / local) * height ** 2 * period * (1 + 0.04 * gap)) /
      (2 * Math.PI * torque * YEARS_PER_MYR)
    )
  }
  const cooling = (7 * GAS_ACCRETION_MODEL.coolingMyr) / (24 * core ** 3)
  const lifetime = disk.gasLifetime
  const start = Math.max(0, elapsed - duration - cooling)
  const transition = Math.max(start, elapsed - duration)
  const coreExposure = lifetime * (Math.exp(-start / lifetime) - Math.exp(-transition / lifetime))
  const gasExposure = lifetime * (Math.exp(-transition / lifetime) - Math.exp(-elapsed / lifetime))
  const slope = DISK_MODEL.surfaceExponent + 0.5 * Math.sqrt(orbit / disk.radius)
  const exposure =
    coreExposure / timescale(core, 2.7 + 1.1 * slope) +
    (GIANT_MIGRATION_MODEL.rateScale * gasExposure) / timescale(mass)
  const trap = (disk.mass * (spinDays / 365.25) ** 2) ** (1 / 3)
  return Math.min(orbit, Math.max(disk.inner, trap, orbit * Math.exp(-exposure)))
}

/** Isothermal type-I estimate for an isolated inner rocky embryo; never moves a body into its disruption zone. */
export const migrateOrbit = (
  planet: Pick<PlanetSeed, 'core' | 'gas' | 'orbit'>,
  disk: ProtoplanetaryDisk,
  duration: number,
  spinDays: number,
): number => {
  const {core, gas, orbit} = planet
  const {
    density,
    height,
    stellarMass: stellar,
    localMass: local,
    period,
  } = diskInteraction(disk, orbit)
  if (duration <= 0 || density <= 0 || core <= 0 || gas > core || orbit >= disk.snowLine) {
    return orbit
  }
  const thermalMass = 3 * height ** 3 * stellar
  if (core + gas >= thermalMass) {
    return orbit
  }
  const slope =
    DISK_MODEL.surfaceExponent + (2 - DISK_MODEL.surfaceExponent) * Math.sqrt(orbit / disk.radius)
  const timescale =
    ((((stellar / (core + gas)) * stellar) / local) * height ** 2 * period) /
    (2 * Math.PI) /
    (2.7 + 1.1 * slope) /
    YEARS_PER_MYR
  const corotation = (disk.mass * (spinDays / 365.25) ** 2) ** (1 / 3)
  const roche = 2.44 * MODEL.earthRadiusAu * core ** 0.27 * (stellar / core) ** (1 / 3)
  const stellarSurface = 1.2 * MODEL.solarRadiusAu * disk.mass ** 0.8
  const minimum = Math.max(corotation, roche, stellarSurface)
  return Math.min(
    orbit,
    Math.max(minimum, orbit * Math.exp((-duration * MODEL.rateScale) / timescale)),
  )
}
