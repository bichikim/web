const RANGE = 4294967296
const KEY_MULTIPLIER = 16777619
const MULTIPLIER = 1664525
const INCREMENT = 1013904223
/** Creates an independent deterministic stream for each system, separate from turn events. */
export const createRandom = (seed: number, key: string): (() => number) => {
  let value = ((Math.trunc(seed) % RANGE) + RANGE) % RANGE
  for (const character of key) {
    value = (Math.imul(value + character.charCodeAt(0), KEY_MULTIPLIER) + RANGE) % RANGE
  }
  return () => {
    value = (Math.imul(value, MULTIPLIER) + INCREMENT + RANGE) % RANGE
    return value / RANGE
  }
}
