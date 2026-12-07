import {createRandom} from './random'
const FULL_CIRCLE = Math.PI * 2
const SOLVER_STEPS = 8
export interface StellarPhase {
  readonly rotation: number
  /** Relative position for a unit semimajor axis, measured from the focus. */
  readonly x: number
  readonly y: number
}
/** Samples a fixed orbital direction and mean anomaly without consuming formation or turn randomness. */
export const stellarOrbit = (seed: number, key: string, eccentricity: number): StellarPhase => {
  const random = createRandom(seed, `stellar-layout:${key}`)
  const rotation = random() * FULL_CIRCLE
  const mean = random() * FULL_CIRCLE
  let anomaly = mean
  for (let step = 0; step < SOLVER_STEPS; step += 1) {
    anomaly -=
      (anomaly - eccentricity * Math.sin(anomaly) - mean) / (1 - eccentricity * Math.cos(anomaly))
  }
  const x = Math.cos(anomaly) - eccentricity
  const y = Math.sqrt(1 - eccentricity ** 2) * Math.sin(anomaly)
  return {
    rotation,
    x: x * Math.cos(rotation) - y * Math.sin(rotation),
    y: x * Math.sin(rotation) + y * Math.cos(rotation),
  }
}
