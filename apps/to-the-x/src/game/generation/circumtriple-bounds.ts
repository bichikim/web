import type {Star} from '../types'
import {circumbinaryLimit} from './binary-limits'
import {hierarchyLimit} from './hierarchy-limit'
/** Conservative nested-binary approximation for a single disk outside all three coplanar stars. */
export const circumtripleBounds = (star: Star) => {
  const [inner, outer] = star.companions ?? []
  if (star.companions?.length !== 2 || inner === undefined || outer === undefined) {
    return null
  }
  const pairMass = star.mass + inner.mass
  const stable =
    outer.orbit / inner.orbit > hierarchyLimit(pairMass, outer.mass, outer.eccentricity)
  const separated = outer.orbit * (1 - outer.eccentricity) > inner.orbit * (1 + inner.eccentricity)
  if (!stable || !separated) {
    return null
  }
  // Include the finite inner binary extent rather than treating it as an exact point mass.
  const pairExtent =
    (inner.orbit * (1 + inner.eccentricity) * Math.max(star.mass, inner.mass)) / pairMass
  return {
    inner: Math.max(
      circumbinaryLimit(star.mass, inner),
      circumbinaryLimit(pairMass, outer) + pairExtent,
    ),
    lifetime: Math.min(star.lifetime, inner.lifetime, outer.lifetime),
    luminosity: star.luminosity + inner.luminosity + outer.luminosity,
    mass: pairMass + outer.mass,
  }
}
