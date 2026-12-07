import {GALAXY_FRAME, type GalaxyCatalog} from '../game/generation/galaxy'
import type {CameraView} from '../use-chart-camera'
import {starData} from './star-data'
const PADDING = 20
/** Packs only visible stars in clip space, avoiding large GPU world-coordinate cancellation. */
interface ViewportSize {
  readonly width: number
  readonly height: number
  readonly fit: number
}
export const starViewport = (catalog: GalaxyCatalog, view: CameraView, size: ViewportSize) => {
  const scale = size.fit * view.scale
  const origin = {
    x: GALAXY_FRAME.width / 2 - view.x / view.scale,
    y: GALAXY_FRAME.height / 2 - view.y / view.scale,
  }
  const halfWidth = (size.width / 2 + PADDING) / scale
  const halfHeight = (size.height / 2 + PADDING) / scale
  const markers = catalog.visible({
    bottom: origin.y + halfHeight,
    left: origin.x - halfWidth,
    right: origin.x + halfWidth,
    top: origin.y - halfHeight,
  })
  return starData(markers, origin, {x: (2 * scale) / size.width, y: -(2 * scale) / size.height})
}
