import {createRandom} from './random'
import type {Planet} from '../types'

/* eslint-disable no-magic-numbers -- Terrain harmonics and display thresholds shape the procedural surface. */
export interface ColonyTerrain {
  readonly hasOcean: boolean
  readonly heightAt: (horizontal: number, vertical: number) => number
}
export const COAST_HEIGHT = 0.12
export const INLAND_HEIGHT = 0.27

interface Continent {
  readonly coast: number
  readonly x: number
  readonly y: number
  readonly z: number
}

const continentsFor = (random: () => number): readonly Continent[] => {
  const count = 2 + Math.floor(random() * 4)
  const coverage = 0.4 + random() * 0.25
  const averageCoast = (1 - coverage) ** (1 / count)
  return Array.from({length: count}, () => {
    const y = 2 * random() - 1
    const longitude = random() * 2 * Math.PI
    const rim = Math.sqrt(1 - y ** 2)
    return {
      coast: averageCoast + (random() - 0.5) * 0.14,
      x: rim * Math.cos(longitude),
      y,
      z: rim * Math.sin(longitude),
    }
  })
}

/** Samples the same normalized surface coordinates for both terrain colour and plot placement. */
export const createColonyTerrain = (
  planet: Pick<Planet, 'formation' | 'habitat' | 'id'>,
  worldSeed = 0,
): ColonyTerrain => {
  const random = createRandom(worldSeed, `colony-surface:${planet.id}`)
  const continents = continentsFor(random)
  const warpPhase = random() * 2 * Math.PI
  const coastPhase = random() * 2 * Math.PI
  const detailPhase = random() * 2 * Math.PI
  const heightAt = (horizontal: number, vertical: number) => {
    const latitude = (0.5 - vertical) * Math.PI
    const longitude = horizontal * 2 * Math.PI
    const rim = Math.cos(latitude)
    const x = rim * Math.cos(longitude)
    const y = Math.sin(latitude)
    const z = rim * Math.sin(longitude)
    let inland = -Infinity
    for (const continent of continents) {
      const proximity = x * continent.x + y * continent.y + z * continent.z
      inland = Math.max(inland, proximity - continent.coast)
    }
    const warp = Math.sin(5 * x - 4 * y + 3 * z + warpPhase)
    const bays = Math.sin(8 * x + 6 * z + warp + coastPhase) * Math.cos(7 * y - 4 * z)
    const islands = Math.sin(15 * z - 9 * y + 11 * x + detailPhase) * Math.cos(12 * x + 5 * y)
    return COAST_HEIGHT + 2.5 * (inland + 0.14 * bays + 0.045 * islands)
  }
  return {
    hasOcean: planet.habitat >= 0.7 && planet.formation?.kind !== 'icy',
    heightAt,
  }
}
