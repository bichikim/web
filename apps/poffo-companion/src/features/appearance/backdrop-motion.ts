interface CameraPlacement {
  readonly x: number
  readonly y: number
  readonly zoom: number
}

const PAN_FRACTION = 0.1
const CHARACTER_ZOOM_REFERENCE = 1.5
const BACKDROP_ZOOM_REFERENCE = 1.03
const ZOOM_EXPONENT = Math.log(BACKDROP_ZOOM_REFERENCE) / Math.log(CHARACTER_ZOOM_REFERENCE)
const COVER_SCALE = 1.08

export const backdropMotion = ({x, y, zoom}: CameraPlacement = {x: 0, y: 0, zoom: 1}) => {
  // Leave enough image beyond the viewport for the background to move at minimum zoom.
  const scale = COVER_SCALE * zoom ** ZOOM_EXPONENT
  return {panLimit: (scale - 1) / 2, scale, x: x * PAN_FRACTION, y: y * PAN_FRACTION}
}
