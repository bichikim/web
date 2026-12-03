/* eslint-disable no-magic-numbers -- Present-day population calibration and conditional mass ranges: population.md. */
import type {StellarBody} from '../types'
import {sampleNormal} from './sample-normal'

const boundary = (temperature: number) =>
  temperature < 9000
    ? (temperature / 5772) ** (1 / 0.6)
    : ((temperature / 5772) ** 4 / 1.5) ** (1 / 1.9)

/** Primary-system weights are calibrated against the component census, including generated companions. */
export const STELLAR_POPULATION = [
  {maximum: boundary(3900), minimum: 0.08, spectral: 'M', weight: 0.765772},
  {maximum: boundary(5300), minimum: boundary(3900), spectral: 'K', weight: 0.131007},
  {maximum: boundary(6000), minimum: boundary(5300), spectral: 'G', weight: 0.065656},
  {maximum: boundary(7300), minimum: boundary(6000), spectral: 'F', weight: 0.022542},
  {maximum: boundary(10000), minimum: boundary(7300), spectral: 'A', weight: 0.013203},
  {maximum: boundary(30000), minimum: boundary(10000), spectral: 'B', weight: 0.000439},
  {maximum: 80, minimum: boundary(30000), spectral: 'O', weight: 0.000000574},
] as const
const BLACK_HOLE_WEIGHT = 0.001381
const TOTAL = STELLAR_POPULATION.reduce((sum, entry) => sum + entry.weight, BLACK_HOLE_WEIGHT)
export interface StellarSample {
  readonly kind: NonNullable<StellarBody['kind']>
  readonly mass: number
}

/** Number densities describe living stars, not birth masses; the within-class tail includes short massive-star lifetimes. */
export const sampleStellarPopulation = (random: () => number): StellarSample => {
  const draw = random() * TOTAL
  let cumulative = 0
  for (const entry of STELLAR_POPULATION) {
    cumulative += entry.weight
    if (draw < cumulative) {
      const exponent = entry.spectral === 'M' ? 1.3 : entry.minimum >= 2 ? 4.8 : 2.3
      const power = 1 - exponent
      const mass =
        (entry.minimum ** power + random() * (entry.maximum ** power - entry.minimum ** power)) **
        (1 / power)
      return {kind: 'main-sequence', mass}
    }
  }
  return {
    kind: 'black-hole',
    mass: Math.max(4, Math.min(40, 14 * 10 ** (0.2 * sampleNormal(random)))),
  }
}
