/* eslint-disable no-magic-numbers -- Unit-sphere projection and a secondary wave harmonic. */
import type {SurfacePoint} from './surface-light'
interface SpherePoint extends SurfacePoint {
  readonly z: number
}
export interface SurfaceBand {
  /** Center latitude on the unit sphere, in radians. */
  readonly latitude: number
  /** Angular width of the ribbon, in radians. */
  readonly width: number
  /** Viewing tilt of the poles, in radians. */
  readonly tilt: number
  /** Latitude variation for wavy bands, in radians; zero keeps a latitude circle. */
  readonly wave: number
  /** Whole-number wave cycles around a full longitude turn. */
  readonly frequency: number
  /** Seeded angular offset of the surface variation. */
  readonly phase: number
}
const SEGMENTS = 64
const projectLatitude = (latitude: number, longitude: number, tilt: number): SpherePoint => {
  const clamped = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, latitude))
  const height = Math.sin(clamped)
  const depth = Math.cos(clamped) * Math.cos(longitude)
  return {
    x: Math.cos(clamped) * Math.sin(longitude),
    y: height * Math.cos(tilt) - depth * Math.sin(tilt),
    z: height * Math.sin(tilt) + depth * Math.cos(tilt),
  }
}
const visiblePolygon = (vertices: readonly SpherePoint[]): readonly SurfacePoint[] =>
  vertices.flatMap((point, index) => {
    const previous = vertices[(index + vertices.length - 1) % vertices.length]
    const front = point.z >= 0
    const crossing = front !== previous.z >= 0
    const fraction = crossing ? previous.z / (previous.z - point.z) : 0
    const intersection = crossing
      ? [
          {
            x: previous.x + (point.x - previous.x) * fraction,
            y: previous.y + (point.y - previous.y) * fraction,
          },
        ]
      : []
    return front ? [...intersection, {x: point.x, y: point.y}] : intersection
  })
/** Projects a latitude ribbon onto a unit disc, clipping its hidden half at the limb. */
export const projectSurfaceBand = (band: SurfaceBand): readonly (readonly SurfacePoint[])[] => {
  const edges = Array.from({length: SEGMENTS + 1}, (_, index) => {
    const longitude = (index * 2 * Math.PI) / SEGMENTS
    const latitude =
      band.latitude +
      band.wave *
        (Math.sin(longitude * band.frequency + band.phase) +
          0.25 * Math.sin(longitude * 5 + band.phase))
    return {
      lower: projectLatitude(latitude + band.width / 2, longitude, band.tilt),
      upper: projectLatitude(latitude - band.width / 2, longitude, band.tilt),
    }
  })
  return edges
    .slice(0, -1)
    .map((edge, index) =>
      visiblePolygon([edge.upper, edges[index + 1].upper, edges[index + 1].lower, edge.lower]),
    )
    .filter((polygon) => polygon.length >= 3)
}
