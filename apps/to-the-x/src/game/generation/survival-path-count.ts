import {createRandom} from './random'
import {SETTINGS} from '../settings/current'
/** Reproducible number of guaranteed alternatives, independent of planet and turn-event streams. */
export const survivalPathCount = (seed: number): number =>
  1 + Math.floor(createRandom(seed, 'survival-paths')() * SETTINGS.generation.start.maximumPaths)
