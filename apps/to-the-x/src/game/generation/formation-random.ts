/* eslint-disable no-bitwise -- The 32-bit avalanche finalizer requires XOR and unsigned shifts. */
import {createRandom} from './random'
const RANGE = 4294967296
const MIX = {first: 0x85ebca6b, middleShift: 13, second: 0xc2b2ae35, shift: 16}
/** Avalanches the formation stream seed so related system keys do not correlate disk size with stellar class. */
export const createFormationRandom = (seed: number, key: string): (() => number) => {
  let value = Math.floor(createRandom(seed, key)() * RANGE)
  value ^= value >>> MIX.shift
  value = Math.imul(value, MIX.first)
  value ^= value >>> MIX.middleShift
  value = Math.imul(value, MIX.second)
  value = (value ^ (value >>> MIX.shift)) >>> 0
  return createRandom(value, key)
}
