import {FillGradient, Graphics} from 'pixi.js'
import type {SurfacePoint} from './surface-light'
interface OrbitFootprint {
  readonly center: SurfacePoint
  readonly distance: number
  readonly radius: number
}

const MINIMUM_EXTENT = 600
const OUTER_ORBIT_STOP = 0.56

/** Keeps enough light behind the outermost orbit for its shadows to fade visibly. */
export const createSpaceBackdrop = (
  position: SurfacePoint,
  orbits: readonly OrbitFootprint[],
): Graphics => {
  const extent = Math.max(
    MINIMUM_EXTENT,
    ...orbits.map(
      ({center, distance, radius}) =>
        Math.hypot(center.x - position.x, center.y - position.y) + distance + radius,
    ),
  )
  const wash = new FillGradient({
    center: {x: 0.5, y: 0.5},
    colorStops: [
      {color: '#2f2f2f', offset: 0},
      {color: '#282828', offset: 0.32},
      {color: '#222222', offset: OUTER_ORBIT_STOP},
      {color: '#151515', offset: 0.78},
      {color: '#000000', offset: 1},
    ],
    outerRadius: 0.5,
    textureSize: 64,
    type: 'radial',
  })
  const graphic = new Graphics({eventMode: 'none', label: 'space-backdrop'})
    .circle(0, 0, extent / OUTER_ORBIT_STOP)
    .fill(wash)
  graphic.position.set(position.x, position.y)
  graphic.once('destroyed', () => wash.destroy())
  return graphic
}
