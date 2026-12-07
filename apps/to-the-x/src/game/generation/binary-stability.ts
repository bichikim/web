/* eslint-disable no-magic-numbers -- Model coefficients and physical unit conversions are documented in formation.md. */
import {circumbinaryLimit, circumstellarLimit} from './binary-limits'
import {circumtripleBounds} from './circumtriple-bounds'
import type {Star} from '../types'
interface OrbitalRegion {
  readonly inner: number
  readonly outer: number
}
/** Holman–Wiegert test-particle fits; triples apply a separate outer hierarchical truncation. */
export const binaryStability = (
  star: Star,
  disk: OrbitalRegion,
  architecture: 'auto' | 'circumstellar' = 'auto',
) => {
  if (architecture === 'auto' && star.planetaryOrbit === 'circumtriple') {
    const bounds = circumtripleBounds(star)
    const inner = bounds === null ? disk.outer : Math.max(disk.inner, bounds.inner)
    return {
      ...(bounds ?? {lifetime: star.lifetime, luminosity: star.luminosity, mass: star.mass}),
      inner,
      outer: Math.max(inner, disk.outer),
    }
  }
  const [companion, ...outer] = star.companions ?? []
  if (companion === undefined) {
    return {...disk, lifetime: star.lifetime, luminosity: star.luminosity, mass: star.mass}
  }
  const primaryOuter = Math.min(disk.outer, circumstellarLimit(star.mass, companion))
  const pairInner = Math.max(disk.inner, circumbinaryLimit(star.mass, companion))
  const pairMass = star.mass + companion.mass
  let enclosed = pairMass
  let pairOuter = disk.outer
  for (const body of outer) {
    pairOuter = Math.min(pairOuter, circumstellarLimit(enclosed, body))
    enclosed += body.mass
  }
  const primarySpan = Math.log(Math.max(1, primaryOuter / disk.inner))
  const pairSpan = Math.log(Math.max(1, pairOuter / pairInner))
  return architecture === 'auto' && pairSpan > primarySpan
    ? {
        inner: pairInner,
        lifetime: Math.min(star.lifetime, companion.lifetime),
        luminosity: star.luminosity + companion.luminosity,
        mass: pairMass,
        outer: Math.max(pairInner, pairOuter),
      }
    : {
        inner: disk.inner,
        lifetime: star.lifetime,
        luminosity: star.luminosity,
        mass: star.mass,
        outer: Math.max(disk.inner, primaryOuter),
      }
}
