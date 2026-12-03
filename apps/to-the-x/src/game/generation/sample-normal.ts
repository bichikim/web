/* eslint-disable no-magic-numbers -- Model coefficients and physical unit conversions are documented in formation.md. */
/** Box–Muller standard normal draw, with no cached or global random state. */
export const sampleNormal = (random: () => number) =>
  Math.sqrt(-2 * Math.log(Math.max(Number.EPSILON, random()))) * Math.cos(2 * Math.PI * random())
