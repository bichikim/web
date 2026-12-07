import type {StellarBody} from '../types'

const KILOMETRES_PER_AU = 149597870.7
const SOLAR_RADIUS_AU = 0.00465047
const SOLAR_TEMPERATURE = 5772

export const stellarRadiusAU = (body: StellarBody): number =>
  body.kind === 'black-hole'
    ? (body.horizon ?? 0) / KILOMETRES_PER_AU
    : Math.sqrt(body.luminosity) * (SOLAR_TEMPERATURE / body.temperature) ** 2 * SOLAR_RADIUS_AU
