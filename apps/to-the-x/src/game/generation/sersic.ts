const MEDIAN = {1: 1.678, 2: 3.672, 3: 5.67, 4: 7.669} as const
const MINIMUM = 1e-12
/** Projected Sérsic radius with the area Jacobian included; effectiveRadius encloses half the untruncated profile. */
export const sampleSersic = (
  random: () => number,
  index: keyof typeof MEDIAN,
  effectiveRadius: number,
): number => {
  let product = 1
  for (let count = 0; count < 2 * index; count += 1) {
    product *= Math.max(MINIMUM, random())
  }
  const gamma = -Math.log(product)
  return effectiveRadius * (gamma / MEDIAN[index]) ** index
}
