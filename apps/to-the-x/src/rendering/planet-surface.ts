import {FillGradient, type Graphics} from 'pixi.js'
import {drawPlanetPattern} from './planet-pattern'
import type {Planet} from '../game/types'
import type {SurfacePoint} from './surface-light'
export interface SurfaceStyle extends SurfacePoint {
  /** Base fill from the visible planet type or its current discovery level. */
  readonly color: number | string
  /** Direction toward the combined luminous stars; null omits directional shading. */
  readonly light: SurfacePoint | null
}
/** Fills and shades a glyph; gradient textures belong to the graphic's lifetime. */
export const drawPlanetSurface = (graphic: Graphics, planet: Planet, style: SurfaceStyle): void => {
  const {x, y, color, light} = style
  const {radius} = planet
  graphic.circle(x, y, radius).fill(color)
  drawPlanetPattern(graphic, planet, {x, y})
  if (light !== null) {
    const shading = new FillGradient({
      colorStops: [
        {color: '#000000f5', offset: 0},
        {color: '#000000d0', offset: 0.35},
        {color: '#00000060', offset: 0.5},
        {color: '#00000000', offset: 0.7},
        {color: '#ffffff18', offset: 1},
      ],
      end: {x: radius, y: 0},
      start: {x: -radius, y: 0},
      textureSize: 64,
      textureSpace: 'global',
      type: 'linear',
    })
    // Rotate the local fill with the disc so mixed-sign directions keep the same gradient axis.
    graphic.save().rotateTransform(Math.atan2(light.y, light.x)).translateTransform(x, y)
    graphic.circle(0, 0, radius).fill(shading).restore()
    graphic.once('destroyed', () => shading.destroy())
  }
}
