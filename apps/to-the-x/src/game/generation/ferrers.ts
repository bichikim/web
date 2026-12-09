const TAU = 2 * Math.PI
/** Samples an elliptical Ferrers surface profile proportional to (1-m²)^exponent inside m<1. */
export const sampleFerrers = (
  random: () => number,
  length: number,
  width: number,
  exponent: number,
) => {
  const radius = Math.sqrt(1 - random() ** (1 / (exponent + 1)))
  const angle = TAU * random()
  return {x: length * radius * Math.cos(angle), y: width * radius * Math.sin(angle)}
}
