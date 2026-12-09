import {LARGE_SATELLITE_RADIUS} from './satellite-size'
/* eslint-disable no-magic-numbers -- Formation budgets and approximation parameters: satellites.md. */
import type {Planet, SatelliteOrbit, Star} from '../types'
import {generatePlanet} from './planet'
import {createNameGenerator} from './names'
import {createRandom} from './random'
import {sampleNormal} from './sample-normal'
import {SATELLITE_UNITS, satelliteLimits, tidalFlux} from './satellite-physics'

const MODEL = {
  massScatter: 0.35,
  minimumMass: (LARGE_SATELLITE_RADIUS / 1.2) ** (1 / 0.3),
  mutualHill: 6,
  regularFraction: 0.0001,
}
interface MoonBudget {
  readonly mass: number
  readonly momentum: number
  readonly origin: SatelliteOrbit['origin']
}
const formationBudget = (parent: Planet, stellarMass: number, random: () => number): MoonBudget => {
  const body = parent.formation!
  const core = body.coreMass ?? body.mass
  if (body.mass - core > body.mass * 0.01) {
    return {
      mass: Math.min(
        core * 0.02,
        body.mass * MODEL.regularFraction * 10 ** (MODEL.massScatter * sampleNormal(random)),
      ),
      momentum: Infinity,
      origin: 'regular',
    }
  }
  const impactor = 0.02 + 0.38 * random() ** 2
  const parameter = Math.sqrt(random())
  const radius = body.radius * SATELLITE_UNITS.earthRadiusAu
  const speed =
    (((body.eccentricity ** 2 * stellarMass * SATELLITE_UNITS.earthsPerSun) / body.mass) * radius) /
    (2 * body.orbit)
  const retention = Math.max(0, 1 - speed)
  return {
    mass: Math.min(core * 0.05, core * impactor * parameter ** 2 * (1 - parameter) * retention),
    momentum:
      body.mass *
      impactor *
      (1 - impactor) *
      parameter *
      Math.sqrt(2 * body.mass * radius * (1 + speed)) *
      retention,
    origin: 'impact',
  }
}
const moonRadius = (mass: number, composition: 'rocky' | 'icy') =>
  composition === 'rocky' ? mass ** 0.27 : 1.2 * mass ** 0.3
const separatedOrbit = (
  previous: Planet | undefined,
  mass: number,
  parentMass: number,
  orbit: number,
) => {
  if (previous?.satellite === undefined) {
    return orbit
  }
  const ratio =
    (MODEL.mutualHill / 2) * ((previous.formation!.mass + mass) / (3 * parentMass)) ** (1 / 3)
  return ratio >= 1
    ? Infinity
    : Math.max(orbit, (previous.satellite.orbit * (1 + ratio)) / (1 - ratio))
}
const hostStar = (star: Star, parent: Planet): Star => {
  const body = parent.formation!
  const temperature = body.stellarTemperature ?? body.temperature
  const luminosity = (temperature / 255) ** 4 * body.orbit ** 2
  return {
    ...star,
    lifetime: star.age + parent.years / 1e9,
    luminosity,
    mass: body.hostMass ?? star.mass,
    snowLine: 2.7 * Math.sqrt(luminosity),
  }
}

interface MoonCandidate {
  /** Orbit proposed inside the parent stability region. */
  readonly satellite: SatelliteOrbit
  /** Proposed mass after the impact angular momentum constraint, in Earth masses. */
  readonly mass: number
  /** Stable index for the moon identifier and name. */
  readonly index: number
}
const composeMoon = (
  seed: number,
  parent: Planet,
  host: Star,
  candidate: MoonCandidate,
): Planet | undefined => {
  const {satellite, mass, index} = candidate
  const body = parent.formation!
  const {orbit} = satellite
  const diskTemperature =
    (body.temperature ** 4 +
      (500 * (body.mass / 318) ** 0.125) ** 4 *
        ((body.radius * SATELLITE_UNITS.earthRadiusAu) / orbit) ** 2) **
    0.25
  const composition =
    satellite.origin === 'regular'
      ? diskTemperature >= 170
        ? 'rocky'
        : 'icy'
      : body.kind === 'rocky'
        ? 'rocky'
        : 'icy'
  const radius = moonRadius(mass, composition)
  const bounds = satelliteLimits(
    {eccentricity: body.eccentricity, mass: body.mass, orbit: body.orbit, stellarMass: host.mass},
    {eccentricity: satellite.eccentricity, mass, radius},
  )
  if (
    radius < LARGE_SATELLITE_RADIUS ||
    orbit * (1 - satellite.eccentricity) <= bounds.inner ||
    orbit * (1 + satellite.eccentricity) >= bounds.outer
  ) {
    return undefined
  }
  const heatFlux =
    tidalFlux(body.mass, radius, orbit, satellite.eccentricity) +
    0.25 *
      5.670374419e-8 *
      body.temperature ** 4 *
      ((body.radius * SATELLITE_UNITS.earthRadiusAu) / orbit) ** 2
  const id = `${parent.id}-moon-${index + 1}`
  const name = createNameGenerator(seed, `moon-names:${parent.id}`)(index)
  const moon = generatePlanet(
    {composition, core: mass, gas: 0, heatFlux, id, name, orbit: body.orbit, worldSeed: seed},
    host,
    createRandom(seed, `moon:${id}`),
    createRandom(seed, `resources:${id}`),
  )
  return {
    ...moon,
    formation: {...moon.formation!, eccentricity: body.eccentricity},
    radius: Math.min(5, Math.max(2.5, moon.radius * 0.6)),
    satellite,
  }
}
const formMoons = (
  seed: number,
  star: Star,
  parent: Planet,
  material: number,
): readonly Planet[] => {
  const body = parent.formation!
  const host = hostStar(star, parent)
  const random = createRandom(seed, `moons:${parent.id}`)
  const budget = formationBudget(parent, host.mass, random)
  let remaining = Math.min(material, budget.mass)
  let {momentum} = budget
  const moons: Planet[] = []
  while (remaining >= MODEL.minimumMass) {
    const previous = moons.at(-1)
    const fraction = budget.origin === 'regular' ? 0.2 + 0.4 * random() : 0.8 + 0.2 * random()
    const proposed = remaining * fraction
    const eccentricity =
      budget.origin === 'regular' ? 0.0001 + random() * 0.005 : 0.001 + random() * 0.02
    const composition = budget.origin === 'impact' && body.kind === 'rocky' ? 'rocky' : 'icy'
    const bounds = satelliteLimits(
      {eccentricity: body.eccentricity, mass: body.mass, orbit: body.orbit, stellarMass: host.mass},
      {eccentricity, mass: proposed, radius: moonRadius(proposed, composition)},
    )
    const inner = Math.max(bounds.inner * 1.15, body.radius * SATELLITE_UNITS.earthRadiusAu * 1.5)
    const outer =
      budget.origin === 'regular'
        ? Math.min(bounds.outer, body.radius * SATELLITE_UNITS.earthRadiusAu * 30)
        : bounds.outer
    const candidate =
      previous?.satellite === undefined
        ? budget.origin === 'regular'
          ? inner * (1.1 + random() * 0.4)
          : inner * Math.max(1, outer / inner) ** (0.3 + random() * 0.5)
        : previous.satellite.orbit * (1.5 + random()) ** (2 / 3)
    const orbit = separatedOrbit(previous, proposed, body.mass, candidate)
    const mass = Math.min(proposed, momentum / Math.sqrt(body.mass * orbit))
    const satellite: SatelliteOrbit = {
      eccentricity,
      orbit,
      origin: budget.origin,
      parent: parent.id,
      period: Math.sqrt(orbit ** 3 / (body.mass / SATELLITE_UNITS.earthsPerSun)),
    }
    const valid =
      orbit * (1 + eccentricity) <= outer &&
      orbit * (1 - eccentricity) >= inner &&
      mass >= MODEL.minimumMass &&
      Number.isFinite(orbit)
    const moon = valid
      ? composeMoon(seed, parent, host, {index: moons.length, mass, satellite})
      : undefined
    if (moon === undefined) {
      remaining = 0
    } else {
      moons.push(moon)
      remaining -= mass
      momentum -= mass * Math.sqrt(body.mass * orbit)
    }
  }
  return moons
}
/** Generates major moons from the explicit unspent solid budget in Earth masses; parents are unchanged. */
export const generateSatellites = (
  seed: number,
  star: Star,
  parents: readonly Planet[],
  remainingSolids: number,
): readonly Planet[] => {
  let material = Math.max(0, remainingSolids)
  const moons: Planet[] = []
  for (const parent of parents.filter(
    (body) => body.formation !== null && body.satellite === undefined,
  )) {
    const formed = formMoons(seed, star, parent, material)
    moons.push(...formed)
    material -= formed.reduce((sum, moon) => sum + moon.formation!.mass, 0)
  }
  return moons
}
