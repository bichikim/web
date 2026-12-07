import type {Planet, Star, StartSystemKind} from '../types'

/** Classifies shared-centre starts while retaining historical split-system labels. */
export const startSystemKind = (star: Star, planet: Planet): StartSystemKind => {
  const companions = star.companions?.length ?? 0
  if (companions === 0) {
    return 'single'
  }
  if (companions === 2 && star.planetaryOrbit === 'circumtriple') {
    return 'triple'
  }
  if (companions > 1) {
    return 'multiple'
  }
  return (planet.formation?.hostMass ?? star.mass) > star.mass ? 'close-binary' : 'wide-binary'
}
