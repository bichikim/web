import {EMPTY_RESOURCES, EMPTY_SOURCES} from '../catalog'
import type {Planet, PlanetFormation, Star} from '../types'
import {generateResources} from './resources'
import {createRandom} from './random'
import {habitatCeiling, habitatEnvironment} from './habitat'
export interface PlanetSeed {
  /** Stable celestial identifier. */
  readonly id: string
  /** Procedural display name. */
  readonly name: string
  /** Stellar semimajor axis in AU, including the parent orbit for a moon. */
  readonly orbit: number
  /** Solid mass in Earth masses. */
  readonly core: number
  /** Envelope mass in Earth masses. */
  readonly gas: number
  /** Solid composition from the local formation environment; omission uses the stellar snow line. */
  readonly composition?: 'rocky' | 'icy'
  /** Additional absorbed heat in W/m²; omission uses stellar irradiation alone. */
  readonly heatFlux?: number
  /** Seeds the local environment without advancing the orbit or resource streams. */
  readonly worldSeed?: number
}
const PLANET_MODEL = {
  area: 12,
  climateWidth: 100,
  developedRatio: 0.55,
  droneChance: 0.06,
  earthTemperature: 255,
  eccentricity: 0.06,
  ecologicalChance: 0.6,
  giantBase: 5,
  giantExponent: 0.4,
  giantMaximum: 14,
  giantRadius: 1.5,
  glyphBase: 5,
  gravityLimit: 3,
  hotTemperature: 400,
  iceCore: 4,
  iceExponent: 0.3,
  iceRadius: 1.2,
  lavaTemperature: 1500,
  maximumGlyph: 17,
  maximumHabitat: 0.95,
  maximumYears: 1000000000000,
  minimumHabitat: 0.05,
  observationCenter: 0.5,
  observationSpread: 0.3,
  orbitPower: 3,
  radiationConstant: 5.670374419e-8,
  radiationExponent: 4,
  rockExponent: 0.27,
  thermalExponent: 0.25,
  yearsPerGigayear: 1000000000,
} as const
const COLORS: Readonly<Record<PlanetFormation['kind'], string>> = {
  'gas-giant': '#d3b38c',
  'ice-giant': '#82becb',
  icy: '#accee0',
  rocky: '#bfa17d',
}
const planetKind = (seed: PlanetSeed, star: Star): PlanetFormation['kind'] => {
  if (seed.gas > seed.core) {
    return 'gas-giant'
  }
  if (seed.composition !== undefined) {
    return seed.composition
  }
  if (seed.orbit < star.snowLine) {
    return 'rocky'
  }
  return seed.core >= PLANET_MODEL.iceCore ? 'ice-giant' : 'icy'
}
const planetRadius = (kind: PlanetFormation['kind'], mass: number): number => {
  switch (kind) {
    case 'rocky':
      return mass ** PLANET_MODEL.rockExponent
    case 'icy':
      return mass ** PLANET_MODEL.iceExponent * PLANET_MODEL.iceRadius
    case 'ice-giant':
      return mass ** PLANET_MODEL.giantExponent * PLANET_MODEL.giantRadius
    case 'gas-giant':
      return Math.min(
        PLANET_MODEL.giantMaximum,
        PLANET_MODEL.giantBase + mass ** PLANET_MODEL.iceExponent,
      )
  }
}
/** Environmental game values derive from orbit, mass and composition; they are not climate predictions. */
export const generatePlanet = (
  seed: PlanetSeed,
  star: Star,
  random: () => number,
  resourceRandom: () => number,
): Planet => {
  const kind = planetKind(seed, star)
  const mass = seed.core + seed.gas
  const radius = planetRadius(kind, mass)
  const stellarTemperature =
    (PLANET_MODEL.earthTemperature * star.luminosity ** PLANET_MODEL.thermalExponent) /
    Math.sqrt(seed.orbit)
  const heat = (seed.heatFlux ?? 0) / PLANET_MODEL.radiationConstant
  const temperature =
    heat > 0
      ? (stellarTemperature ** PLANET_MODEL.radiationExponent + heat) **
        PLANET_MODEL.thermalExponent
      : stellarTemperature
  const substellar =
    heat > 0
      ? (PLANET_MODEL.radiationExponent * stellarTemperature ** PLANET_MODEL.radiationExponent +
          heat) **
        PLANET_MODEL.thermalExponent
      : temperature * Math.SQRT2
  const solid = kind === 'rocky' || kind === 'icy'
  const climate = Math.exp(
    -(((temperature - PLANET_MODEL.earthTemperature) / PLANET_MODEL.climateWidth) ** 2),
  )
  const gravity = Math.min(1, Math.sqrt(mass)) / Math.max(1, mass / PLANET_MODEL.gravityLimit)
  const available = Math.max(1, Math.round(radius ** 2 * PLANET_MODEL.area))
  const body: PlanetFormation = {
    coreMass: seed.core,
    eccentricity: random() * PLANET_MODEL.eccentricity,
    heatFlux: seed.heatFlux,
    hostMass: star.mass,
    kind,
    mass,
    orbit: seed.orbit,
    period: Math.sqrt(seed.orbit ** PLANET_MODEL.orbitPower / star.mass),
    radius,
    stellarTemperature: seed.heatFlux === undefined ? undefined : stellarTemperature,
    substellarTemperature: solid ? substellar : undefined,
    surface: kind === 'rocky' && substellar >= PLANET_MODEL.lavaTemperature ? 'lava' : undefined,
    temperature,
  }
  const environment = solid
    ? habitatEnvironment({
        body,
        random: createRandom(seed.worldSeed ?? 0, `planet-environment:${seed.id}`),
        star,
        stellarTemperature,
      })
    : undefined
  const formation = {...body, environment}
  const limit =
    environment === undefined ? PLANET_MODEL.minimumHabitat : habitatCeiling(environment)
  const habitat = Math.max(
    PLANET_MODEL.minimumHabitat,
    Math.min(PLANET_MODEL.maximumHabitat, climate * gravity, limit),
  )
  const resources = generateResources({formation, habitat, random: resourceRandom, star})
  const living = resources.naturalFood.capacity > 0
  const ecologicalRoll = random()
  const droneRoll = random()
  const ecological = living && ecologicalRoll > PLANET_MODEL.ecologicalChance
  const drones = solid && droneRoll < PLANET_MODEL.droneChance ? 'sleeping' : 'none'
  const observed = Math.max(
    PLANET_MODEL.minimumHabitat,
    Math.min(
      1,
      habitat + (random() - PLANET_MODEL.observationCenter) * PLANET_MODEL.observationSpread,
    ),
  )
  return {
    buildings: [],
    colony: false,
    color:
      formation.surface === 'lava'
        ? '#e58657'
        : living
          ? '#91bd9e'
          : temperature > PLANET_MODEL.hotTemperature
            ? '#c78c67'
            : COLORS[kind],
    deposits: resources.deposits,
    drones,
    ecological,
    formation,
    habitat,
    id: seed.id,
    maxSpace: solid ? available : 0,
    name: seed.name,
    naturalFood: resources.naturalFood,
    nextBuilding: 1,
    observed,
    population: 0,
    professions: {crew: 0, researcher: 0, worker: 0},
    radius: Math.min(PLANET_MODEL.maximumGlyph, PLANET_MODEL.glyphBase + radius * 2),
    regeneration: resources.regeneration,
    sources: {...EMPTY_SOURCES},
    space: solid ? Math.max(1, Math.round(available * PLANET_MODEL.developedRatio)) : 0,
    surveyed: false,
    system: star.system,
    upgrades: [],
    warehouse: {...EMPTY_RESOURCES},
    x: 0,
    y: 0,
    years: Math.min(
      PLANET_MODEL.maximumYears,
      Math.floor((star.lifetime - star.age) * PLANET_MODEL.yearsPerGigayear),
    ),
  }
}
