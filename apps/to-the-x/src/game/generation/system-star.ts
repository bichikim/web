import type {Star, SystemId} from '../types'
import {generateStar} from './star'
import {createRandom} from './random'
import {createDisk} from './protoplanetary-disk'
import {circumtripleBounds} from './circumtriple-bounds'
/** Samples a playable system with one shared planetary centre; sampled separations are never compressed. */
export const generateSystemStar = (seed: number, system: SystemId): Star => {
  const sampled = generateStar(system, createRandom(seed, system))
  const triple: Star = {
    ...sampled,
    companions: sampled.companions?.slice(0, 2),
    planetaryOrbit: 'circumtriple',
  }
  if (circumtripleBounds(triple) !== null) {
    const disk = createDisk(seed, triple)
    if (disk.inner < disk.outer && disk.solids > 0) {
      return triple
    }
  }
  const companion = sampled.companions?.[0]
  const star = {...sampled, companions: companion === undefined ? [] : [companion]}
  return companion !== undefined && createDisk(seed, star).mass > star.mass
    ? star
    : {...star, companions: []}
}
