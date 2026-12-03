/* eslint-disable no-magic-numbers -- Physical constants and satellite stability fits: satellites.md. */
export interface SatelliteHost {
  /** Host planet mass, in Earth masses. */
  readonly mass: number
  /** Stellar semimajor axis, in AU. */
  readonly orbit: number
  /** Stellar orbit eccentricity. */
  readonly eccentricity: number
  /** Central stellar mass, in solar masses. */
  readonly stellarMass: number
}
export interface SatelliteBody {
  /** Moon mass, in Earth masses. */
  readonly mass: number
  /** Moon radius, in Earth radii. */
  readonly radius: number
  /** Prograde satellite eccentricity. */
  readonly eccentricity: number
}
export const SATELLITE_UNITS = {earthRadiusAu: 0.000042635, earthsPerSun: 332946}
/** Fluid Roche disruption and the lower 2006/2020 prograde stability boundaries, in AU. */
export const satelliteLimits = (host: SatelliteHost, moon: SatelliteBody) => {
  const hill =
    host.orbit * (host.mass / (3 * host.stellarMass * SATELLITE_UNITS.earthsPerSun)) ** (1 / 3)
  return {
    inner: 2.44 * moon.radius * SATELLITE_UNITS.earthRadiusAu * (host.mass / moon.mass) ** (1 / 3),
    outer:
      Math.max(
        0,
        Math.min(
          0.4895 * (1 - 1.0305 * host.eccentricity - 0.2738 * moon.eccentricity),
          0.4031 * (1 - 1.123 * host.eccentricity - 0.1862 * moon.eccentricity),
        ),
      ) * hill,
  }
}
/** Synchronous constant-Q tidal dissipation in W/m²; k2/Q=0.003 is a representative rocky-body assumption. */
export const tidalFlux = (
  hostMass: number,
  radius: number,
  orbit: number,
  eccentricity: number,
): number => {
  const mass = hostMass * 5.9722e24
  const distance = orbit * 1.495978707e11
  const size = radius * 6371000
  const motion = Math.sqrt((6.6743e-11 * mass) / distance ** 3)
  return (
    ((21 / (8 * Math.PI)) *
      0.003 *
      6.6743e-11 *
      mass ** 2 *
      size ** 3 *
      motion *
      eccentricity ** 2) /
    distance ** 6
  )
}
