import type {Planet} from '../types'
const EARTH_RADIUS_KM = 6371
const MINIMUM_DIAMETER_KM = 4000
/** Game interaction cutoff, not an astronomical definition of a moon or planet. */
export const LARGE_SATELLITE_RADIUS = MINIMUM_DIAMETER_KM / (2 * EARTH_RADIUS_KM)
export const isLargeSatellite = (planet: Planet): boolean =>
  planet.satellite !== undefined &&
  planet.formation !== null &&
  planet.formation.radius >= LARGE_SATELLITE_RADIUS
