/* eslint-disable no-magic-numbers -- Gap-limited gas growth and units: giant-occurrence.md. */
import type {ProtoplanetaryDisk} from './protoplanetary-disk'
import {diskInteraction} from './disk-interaction'

export const GAS_ACCRETION_MODEL = {
  coolingMyr: 1000,
  viscosity: 0.002,
} as const
interface Accretion {
  /** Solid core mass in Earth masses at the onset of gas accretion. */
  readonly core: number
  /** Formation orbit in AU. */
  readonly orbit: number
  /** Remaining gas-disk lifetime in Myr. */
  readonly duration: number
  /** Unspent local and global gas budget in Earth masses. */
  readonly available: number
}

/** Envelope growth limited by cooling, gap-depleted flow and the supplied gas budget. */
export const accreteGas = (disk: ProtoplanetaryDisk, input: Accretion): number => {
  const {available, core, duration, orbit} = input
  const {
    density,
    height,
    stellarMass: stellar,
    localMass: surface,
    omega,
  } = diskInteraction(disk, orbit)
  if (available <= 0 || core <= 0 || duration <= 0 || density <= 0) {
    return 0
  }
  const initial = core / stellar
  const gap = 1 / (GAS_ACCRETION_MODEL.viscosity * height ** 5)
  const supply = (0.29 * height ** -2 * surface * omega * duration) / stellar
  let lower = initial
  let upper = (core + available) / stellar
  for (let step = 0; step < 24; step += 1) {
    const middle = (lower + upper) / 2
    const growth =
      3 * (initial ** (-1 / 3) - middle ** (-1 / 3)) +
      ((3 * 0.034 * gap) / 5) * (middle ** (5 / 3) - initial ** (5 / 3))
    if (growth > supply) {
      upper = middle
    } else {
      lower = middle
    }
  }
  const cooling = 1 - (3 * duration * core ** 3) / GAS_ACCRETION_MODEL.coolingMyr
  const envelope = cooling > 0 ? core * (cooling ** (-1 / 3) - 1) : available
  return Math.max(0, Math.min(available, envelope, lower * stellar - core))
}
