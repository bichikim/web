/* eslint-disable no-magic-numbers -- Coplanar prograde Mardling-Aarseth criterion; formation.md. */
/** Minimum outer/inner semimajor-axis ratio for an approximately coplanar hierarchical triple. */
export const hierarchyLimit = (
  innerMass: number,
  outerMass: number,
  eccentricity: number,
): number =>
  (2.8 * ((1 + outerMass / innerMass) * (1 + eccentricity)) ** 0.4) / (1 - eccentricity) ** 1.2
