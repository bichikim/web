import {GALAXY_FRAME, galaxyCatalog} from '../game/generation/galaxy'
import type {GalaxySource, SystemId} from '../game/types'
import type {CameraView} from '../use-chart-camera'
import {systemPosition} from './navigation-camera'

const TARGET_COUNT = 8
const SEARCH_STEPS = 11
const SEARCH_RADII = Array.from({length: SEARCH_STEPS}, (_, index) => 2 ** index)
interface ViewportSize {
  /** Available chart width in CSS pixels. */
  readonly width: number
  /** Available chart height in CSS pixels. */
  readonly height: number
}
/** Frames eight local coordinates without materializing system details. */
export const nearbyCamera = (
  world: GalaxySource,
  system: SystemId,
  size: ViewportSize,
): CameraView => {
  const catalog = galaxyCatalog(world)
  const point = systemPosition(system, world)
  const width = Math.max(1, size.width)
  const height = Math.max(1, size.height)
  const fit = Math.min(width / GALAXY_FRAME.width, height / GALAXY_FRAME.height)
  const halfWidth = width / (2 * fit)
  const halfHeight = height / (2 * fit)
  for (const radius of SEARCH_RADII) {
    const neighbors = catalog.visible({
      bottom: point.y + radius,
      left: point.x - (radius * width) / height,
      right: point.x + (radius * width) / height,
      top: point.y - radius,
    })
    if (neighbors.length > TARGET_COUNT) {
      const distances = neighbors
        .map((marker) =>
          Math.max(
            Math.abs(marker.x * GALAXY_FRAME.width - point.x) / halfWidth,
            Math.abs(marker.y * GALAXY_FRAME.height - point.y) / halfHeight,
          ),
        )
        .sort((first, second) => first - second)
      const scale = 2 / (distances[TARGET_COUNT - 1] + distances[TARGET_COUNT])
      return {
        scale,
        x: (GALAXY_FRAME.width / 2 - point.x) * scale,
        y: (GALAXY_FRAME.height / 2 - point.y) * scale,
      }
    }
  }
  return {scale: 1, x: 0, y: 0}
}
