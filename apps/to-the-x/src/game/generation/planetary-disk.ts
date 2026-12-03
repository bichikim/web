/* eslint-disable no-magic-numbers -- Model coefficients and physical unit conversions are documented in formation.md. */
import type {Planet, Star} from '../types'
import {explorationChance} from './exploration'
import {createNameGenerator} from './names'
import {generatePlanet} from './planet'
import {
  diskGas,
  diskSolids,
  gasDensity,
  type ProtoplanetaryDisk,
  solidDensity,
} from './protoplanetary-disk'
import {createRandom} from './random'
import {sampleNormal} from './sample-normal'
import {migrateGiantOrbit, migrateOrbit} from './migration'
import {accreteGas, GAS_ACCRETION_MODEL} from './gas-accretion'

export const ACCRETION_MODEL = {
  coreThreshold: 9,
  earthsPerSun: 332946,
  feedingHill: 40,
  formationScale: 0.0036,
  hillSpacing: 10,
  isolationMass: 0.16,
  maximumGas: 4000,
  minimumMass: 0.03,
  orbitalResolution: 0.24,
  seedMass: 0.1,
} as const
export const growthTime = (disk: ProtoplanetaryDisk, orbit: number, target: number): number => {
  const density = solidDensity(disk, orbit)
  const gas = gasDensity(disk, orbit)
  return (
    3 *
    ACCRETION_MODEL.formationScale *
    (10 / Math.max(Number.EPSILON, density)) *
    orbit ** 0.6 *
    disk.mass ** (-1 / 6) *
    (Math.max(Number.EPSILON, gas) / 2400) ** -0.4 *
    target ** (1 / 3)
  )
}

const minimumOrbit = (star: Star, candidate: Planet, planets: readonly Planet[]) =>
  planets.reduce((minimum, planet) => {
    const left = planet.formation!
    const right = candidate.formation!
    const hill =
      (ACCRETION_MODEL.hillSpacing / 2) *
      ((left.mass + right.mass) / (3 * star.mass * ACCRETION_MODEL.earthsPerSun)) ** (1 / 3)
    const denominator = 1 - right.eccentricity - hill
    return Math.max(
      minimum,
      denominator > 0 ? (left.orbit * (1 + left.eccentricity + hill)) / denominator : Infinity,
    )
  }, 0)

interface RemainingDisk {
  /** Unspent solid budget in Earth masses. */
  readonly solids: number
  /** Unspent gas budget in Earth masses. */
  readonly gas: number
}
const growEmbryo = (
  disk: ProtoplanetaryDisk,
  age: number,
  orbit: number,
  remaining: RemainingDisk,
) => {
  const density = solidDensity(disk, orbit)
  const isolation =
    (ACCRETION_MODEL.isolationMass *
      (ACCRETION_MODEL.feedingHill / 10) ** 1.5 *
      (density / 10) ** 1.5 *
      orbit ** 3) /
    Math.sqrt(disk.mass)
  const time = growthTime(disk, orbit, isolation)
  const feedingWidth =
    orbit *
    ACCRETION_MODEL.feedingHill *
    (isolation / (3 * disk.mass * ACCRETION_MODEL.earthsPerSun)) ** (1 / 3)
  const localSolids = diskSolids(disk, orbit - feedingWidth / 2, orbit + feedingWidth / 2)
  const elapsed = Math.min(age * 1000, disk.gasLifetime)
  const core = Math.min(
    remaining.solids,
    localSolids,
    isolation * Math.min(1, (elapsed / time) ** 3),
  )
  const coreTime = time * (ACCRETION_MODEL.coreThreshold / isolation) ** (1 / 3)
  const earlyCore = Math.min(core, isolation * Math.min(1, (elapsed / time) ** 3))
  const localGas = diskGas(disk, orbit - feedingWidth / 2, orbit + feedingWidth / 2)
  const gas =
    earlyCore >= ACCRETION_MODEL.coreThreshold && coreTime < elapsed
      ? accreteGas(disk, {
          available: Math.min(remaining.gas, localGas, ACCRETION_MODEL.maximumGas),
          core: earlyCore,
          duration: elapsed - coreTime,
          orbit,
        })
      : 0
  const growth = time * (core / isolation) ** (1 / 3)
  const duration = Math.max(0, elapsed - growth)
  const giantDuration = Math.max(
    0,
    elapsed - coreTime - (7 * GAS_ACCRETION_MODEL.coolingMyr) / (24 * earlyCore ** 3),
  )
  return {core, duration, gas, giantDuration}
}

export interface PlanetaryFormation {
  readonly planets: readonly Planet[]
  /** Unspent solids after all accepted cores, including subsequently expelled bodies, in Earth masses. */
  readonly remainingSolids: number
}

/** Resolves growth and migration while retaining the unspent budget for subsequent formation stages. */
export const generatePlanetaryDisk = (
  seed: number,
  star: Star,
  disk: ProtoplanetaryDisk,
): PlanetaryFormation => {
  const host = {
    ...star,
    lifetime: disk.lifetime,
    luminosity: disk.luminosity,
    mass: disk.mass,
    snowLine: disk.snowLine,
  }
  const random = createRandom(seed, `accretion:${star.system}`)
  const name = createNameGenerator(seed, `planets:${star.system}`)
  const spin = Math.max(
    0.5,
    Math.min(15, 5 * 10 ** (0.3 * sampleNormal(createRandom(seed, `spin:${star.system}`)))),
  )
  const cells = Math.ceil(Math.log(disk.outer / disk.inner) / ACCRETION_MODEL.orbitalResolution)
  let planets: Planet[] = []
  let planetCount = 0
  let {solids} = disk
  let gasBudget = disk.gas
  for (let index = 0; index < cells; index += 1) {
    const orbit = disk.inner * Math.exp(ACCRETION_MODEL.orbitalResolution * (index + random()))
    const {core, gas, duration, giantDuration} = growEmbryo(disk, star.age, orbit, {
      gas: gasBudget,
      solids,
    })
    const draw = random()
    if (
      core >= ACCRETION_MODEL.minimumMass &&
      draw < -Math.expm1(-core / ACCRETION_MODEL.seedMass)
    ) {
      const id = `${star.system}-${planetCount + 1}`
      const planetName = name(planetCount)
      const form = (position: number) => {
        const planet = generatePlanet(
          {core, gas, id, name: planetName, orbit: position, worldSeed: seed},
          host,
          createRandom(seed, `planet:${star.system}:${index}`),
          createRandom(seed, `resources:${id}`),
        )
        if (disk.mass === star.mass || star.planetaryOrbit === 'circumtriple') {
          return planet
        }
        const eccentricity = Math.max(
          0,
          Math.min(
            planet.formation!.eccentricity,
            (1 - disk.inner / position) * (1 - 1e-6),
            (disk.outer / position - 1) * (1 - 1e-6),
          ),
        )
        return {...planet, formation: {...planet.formation!, eccentricity}}
      }
      const original = form(orbit)
      const canForm = orbit > minimumOrbit(host, original, planets)
      const giant = gas > core && disk.mass === star.mass
      const obstacles = giant
        ? planets.filter((planet) => planet.formation!.mass * 10 >= core + gas)
        : planets
      const boundary = minimumOrbit(host, original, obstacles)
      const migrated = giant
        ? migrateGiantOrbit(
            {core, gas, orbit},
            disk,
            {duration: giantDuration, elapsedMyr: star.age * 1000},
            spin,
          )
        : planets.length === 0 && disk.mass === star.mass
          ? migrateOrbit({core, gas, orbit}, disk, duration, spin)
          : orbit
      const finalOrbit = Math.min(orbit, Math.max(boundary * (1 + 1e-6), migrated))
      const planet = finalOrbit === orbit ? original : form(finalOrbit)
      const stable =
        (star.companions?.length ?? 0) === 0 ||
        ((disk.mass === star.mass ||
          planet.formation!.orbit * (1 - planet.formation!.eccentricity) >= disk.inner) &&
          planet.formation!.orbit * (1 + planet.formation!.eccentricity) <= disk.outer)
      if (canForm && stable && planet.formation!.orbit > boundary) {
        planets = planets.filter((previous) => finalOrbit > minimumOrbit(host, planet, [previous]))
        planets.push({
          ...planet,
          explorationChance: explorationChance(seed, id),
          formation: {...planet.formation!, initialOrbit: orbit},
        })
        planetCount += 1
        solids -= core
        gasBudget -= gas
      }
    }
  }
  return {planets, remainingSolids: Math.max(0, solids)}
}
