/* eslint-disable no-magic-numbers -- Eggleton Roche-lobe fit; see formation.md. */
import type {StellarBody} from '../types'
import {stellarRadiusAU} from './stellar-radius'
const rocheFraction = (ratio: number) => {
  const root = Math.cbrt(ratio)
  return (0.49 * root ** 2) / (0.6 * root ** 2 + Math.log1p(root))
}
/** Pericentre clearance for two detached stars, using the circular Roche fit conservatively. */
export const stellarContactLimit = (
  primary: StellarBody,
  companion: StellarBody,
  eccentricity: number,
) =>
  (1.2 *
    Math.max(
      stellarRadiusAU(primary) / rocheFraction(primary.mass / companion.mass),
      stellarRadiusAU(companion) / rocheFraction(companion.mass / primary.mass),
    )) /
  (1 - eccentricity)
