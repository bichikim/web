/* eslint-disable no-magic-numbers -- The calibrated initial-disk relation and scatter are documented in formation.md. */
import type {StellarBody} from '../types'
import {sampleNormal} from './sample-normal'
/** Initial gas and solid mass in Earth masses; non-luminous remnants have no primordial disk. */
export const stellarDiskMass = (body: StellarBody, random: () => number): number => {
  const mass = 0.045 * body.mass ** 1.9 * 10 ** (0.5 * sampleNormal(random))
  return body.kind === 'black-hole' ? 0 : Math.min(body.mass * 0.1, mass) * 332946
}
