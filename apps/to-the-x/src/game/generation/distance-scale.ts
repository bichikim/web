import type {GalaxyCatalog} from './galaxy'
import {GALAXY_FRAME} from './layout'

const SAMPLE_COUNT = 256
const REFERENCE_GAP = 4.24
/** Calibrates the projected catalog's sampled median neighbor gap to a local stellar-distance scale. */
export const distanceScale = (catalog: Pick<GalaxyCatalog, 'systems' | 'nearest'>): number => {
  const count = Math.min(SAMPLE_COUNT, catalog.systems.length)
  const gaps = Array.from(
    {length: count},
    (_, index) => catalog.systems[Math.floor((index * catalog.systems.length) / count)],
  )
    .flatMap((marker) => {
      const neighbor = catalog.nearest(
        marker.x * GALAXY_FRAME.width,
        marker.y * GALAXY_FRAME.height,
        undefined,
        marker.id,
      )
      const gap =
        neighbor === undefined
          ? 0
          : Math.hypot(
              (marker.x - neighbor.x) * GALAXY_FRAME.width,
              (marker.y - neighbor.y) * GALAXY_FRAME.height,
            )
      return gap > 0 ? [gap] : []
    })
    .sort((left, right) => left - right)
  if (gaps.length === 0) {
    return 1
  }
  const middle = Math.floor(gaps.length / 2)
  const median = gaps.length % 2 === 0 ? (gaps[middle - 1] + gaps[middle]) / 2 : gaps[middle]
  return REFERENCE_GAP / median
}
