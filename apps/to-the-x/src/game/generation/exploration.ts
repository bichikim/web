import {createRandom} from './random'
import {SETTINGS} from '../settings/current'
export const explorationChance = (seed: number, planet: string): number =>
  SETTINGS.generation.exploration.minimumChance +
  createRandom(seed, `exploration-chance:${planet}`)() *
    SETTINGS.generation.exploration.chanceSpread
