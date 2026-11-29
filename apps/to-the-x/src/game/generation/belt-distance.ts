const DISPLAY = {clearance: 8, innerFraction: 0.35, outerGap: 16}
export interface BeltAnchor {
  /** Physical orbital radius in AU. */
  readonly orbit: number
  /** Existing schematic orbital radius. */
  readonly distance: number
  /** Existing body marker radius. */
  readonly radius: number
}
/** Maps a belt's AU into the existing compressed planet diagram, leaving marker clearance. */
export const beltDistance = (
  orbit: number,
  bodies: readonly BeltAnchor[],
  spacing: number,
  inner: number,
): number => {
  const [first] = bodies
  if (first === undefined) {
    return inner + DISPLAY.outerGap * spacing * Math.log1p(orbit)
  }
  const after = bodies.findIndex((body) => body.orbit > orbit)
  if (after === 0) {
    const fraction = Math.sqrt(orbit / first.orbit)
    const start = first.distance * DISPLAY.innerFraction
    const end = first.distance - first.radius - DISPLAY.clearance
    return start + (end - start) * fraction
  }
  if (after < 0) {
    const last = bodies.at(-1)!
    return (
      last.distance +
      last.radius +
      DISPLAY.clearance +
      DISPLAY.outerGap * spacing * Math.log(orbit / last.orbit)
    )
  }
  const before = bodies[after - 1]
  const following = bodies[after]
  const fraction =
    (Math.sqrt(orbit) - Math.sqrt(before.orbit)) /
    (Math.sqrt(following.orbit) - Math.sqrt(before.orbit))
  const start = before.distance + before.radius + DISPLAY.clearance
  const end = following.distance - following.radius - DISPLAY.clearance
  return start + (end - start) * fraction
}
