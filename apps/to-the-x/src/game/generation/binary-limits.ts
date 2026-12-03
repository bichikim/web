/* eslint-disable no-magic-numbers -- Holman-Wiegert empirical coefficients; formation.md. */
import type {StellarCompanion} from '../types'
export const circumstellarLimit = (mass: number, companion: StellarCompanion) => {
  const ratio = companion.mass / (mass + companion.mass)
  const {eccentricity} = companion
  return (
    companion.orbit *
    (0.464 -
      0.38 * ratio -
      0.631 * eccentricity +
      0.586 * ratio * eccentricity +
      0.15 * eccentricity ** 2 -
      0.198 * ratio * eccentricity ** 2)
  )
}
export const circumbinaryLimit = (mass: number, companion: StellarCompanion) => {
  const ratio = companion.mass / (mass + companion.mass)
  const {eccentricity} = companion
  return (
    companion.orbit *
    (1.6 +
      5.1 * eccentricity -
      2.22 * eccentricity ** 2 +
      4.12 * ratio -
      4.27 * eccentricity * ratio -
      5.09 * ratio ** 2 +
      4.61 * eccentricity ** 2 * ratio ** 2)
  )
}
