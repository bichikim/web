import {Color, GraphicsContext} from 'pixi.js'
import {themeColorNumber} from '../theme/theme'
import {STATION_ANGLE, type StationFace, stationModel} from './station-model'

/* eslint-disable no-magic-numbers -- Colors and shading are adjusted for a small map glyph. */
const {pitch, yaw} = STATION_ANGLE
const cosYaw = Math.cos(yaw)
const sinYaw = Math.sin(yaw)
const cosPitch = Math.cos(pitch)
const sinPitch = Math.sin(pitch)

const projection = ([x, y, z]: StationFace['normal']) => {
  const depth = x * sinYaw + z * cosYaw
  return {
    depth: depth * cosPitch + y * sinPitch,
    x: x * cosYaw - z * sinYaw,
    y: depth * sinPitch - y * cosPitch,
  }
}

/** Stations with matching module counts share a vector drawing on the chart. */
export const stationGlyph = (radius: number, modules: number): GraphicsContext => {
  const {faces, focus} = stationModel(modules)
  const visible = faces
    .filter(({normal}) => projection(normal).depth > 0)
    .map(({material, normal: [x, y, z], points}) => {
      const projected = points.map(([x, y, z]) => projection([x, y - focus.y, z]))
      const depth = projected.reduce((sum, point) => sum + point.depth, 0) / projected.length
      const light = 0.54 + 0.46 * Math.max(0, -x * 0.38 + y * 0.82 + z * 0.42)
      return {depth, light, material, projected}
    })
    .sort((first, second) => first.depth - second.depth)
  const extent = visible.reduce(
    (largest, {projected}) => Math.max(largest, ...projected.map(({x, y}) => Math.hypot(x, y))),
    0,
  )
  const graphic = new GraphicsContext()
  const color = new Color()
  const scale = radius / extent
  for (const {light, material, projected} of visible) {
    const points = projected.flatMap(({x, y}) => [x * scale, y * scale])
    color.setValue(themeColorNumber(material)).multiply([light, light, light])
    graphic.poly(points).fill(color.toNumber())
  }
  return graphic
}
