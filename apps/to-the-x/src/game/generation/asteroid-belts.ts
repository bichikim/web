import {EMPTY_RESOURCES, EMPTY_SOURCES} from '../catalog'
import type {BeltOrbit, Planet, Star} from '../types'
import {explorationChance} from './exploration'
import {createNameGenerator} from './names'
import {createRandom} from './random'
import {type DebrisSupply, generateDebrisBands} from './debris-bands'

/** Game abundance and frequency, independent of the planet-generation random stream. */
export const ASTEROID_MODEL = {
  'energy-source': 180,
  iceMultiplier: 3,
  massExponent: 0.4,
  massReference: 0.0005,
  metal: 900,
  metallicityBase: 10,
  metallicityExponent: 0.5,
  richnessFloor: 0.5,
  richnessSpread: 1.5,
} as const

const createBelt = (seed: number, star: Star, gap: BeltOrbit, index: number): Planet => {
  const id = `${star.system}-belt-${index + 1}`
  const random = createRandom(seed, `resources:${id}`)
  const abundance =
    ((gap.mass ?? ASTEROID_MODEL.massReference) / ASTEROID_MODEL.massReference) **
    ASTEROID_MODEL.massExponent
  const richness =
    abundance * (ASTEROID_MODEL.richnessFloor + random() * ASTEROID_MODEL.richnessSpread)
  const metals =
    ASTEROID_MODEL.metallicityBase ** (star.metallicity * ASTEROID_MODEL.metallicityExponent)
  const orbit = Math.sqrt(gap.inner * gap.outer)
  const energySource = Math.round(
    ASTEROID_MODEL['energy-source'] *
      richness *
      (orbit >= star.snowLine ? ASTEROID_MODEL.iceMultiplier : 1),
  )
  return {
    belt: gap,
    buildings: [],
    colony: false,
    color: '#bfa17d',
    deposits: {
      'energy-source': energySource,
      food: 0,
      metal: Math.round(ASTEROID_MODEL.metal * metals * richness),
      rare: 0,
    },
    drones: 'none',
    ecological: false,
    explorationChance: explorationChance(seed, id),
    formation: null,
    habitat: 0.05,
    id,
    maxSpace: 0,
    name: `${createNameGenerator(seed, `belts:${star.system}`)(index)} 소행성대`,
    naturalFood: {capacity: 0, minimum: 0},
    nextBuilding: 1,
    observed: 0.05,
    population: 0,
    professions: {crew: 0, researcher: 0, worker: 0},
    radius: 0,
    regeneration: 0,
    sources: {...EMPTY_SOURCES},
    space: 0,
    surveyed: false,
    system: star.system,
    upgrades: [],
    warehouse: {...EMPTY_RESOURCES},
    x: 0,
    y: 0,
    years: 0,
  }
}

/** Forms belts from unspent solids in Earth masses and orbital evolution, without a fixed count. */
export const generateAsteroidBelts = (
  seed: number,
  star: Star,
  bodies: readonly Planet[],
  supply: number | DebrisSupply,
): readonly Planet[] =>
  generateDebrisBands(seed, star, bodies, supply).map((band, index) =>
    createBelt(seed, star, band, index),
  )
