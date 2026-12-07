import {GALAXY_FRAME} from '../game/generation/galaxy'
import type {SystemMarker} from '../game/types'
import type {CameraPoint} from '../use-chart-camera'
const STRIDE = 3
const BRIGHTNESS_STEPS = 997
const BRIGHTNESS_BASE = 0.35
const BRIGHTNESS_RANGE = 0.65
const ID_RADIX = 36
/** Subtracts the camera origin in double precision before packing GPU coordinates. */
export const starData = (
  markers: readonly SystemMarker[],
  origin: CameraPoint,
  scale: CameraPoint,
): Float32Array => {
  const data = new Float32Array(markers.length * STRIDE)
  for (const [index, marker] of markers.entries()) {
    const ordinal = Number.parseInt(marker.id.slice('s-'.length), ID_RADIX)
    data[index * STRIDE] = (marker.x * GALAXY_FRAME.width - origin.x) * scale.x
    data[index * STRIDE + 1] = (marker.y * GALAXY_FRAME.height - origin.y) * scale.y
    data[index * STRIDE + 2] =
      BRIGHTNESS_BASE + ((ordinal % BRIGHTNESS_STEPS) / BRIGHTNESS_STEPS) * BRIGHTNESS_RANGE
  }
  return data
}
