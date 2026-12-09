import {systemLayout} from './system-layout'
import {stellarLayout, type StellarLayoutSource} from './stellar-layout'
import {GALAXY_FRAME, galaxyCatalog} from '../game/generation/galaxy'
import type {GalaxySource, SystemId} from '../game/types'
import type {CameraPoint, CameraView} from '../use-chart-camera'
const DEFAULT_WORLD: GalaxySource = {galaxy: 'legacy', seed: 0}
export const MAP_FRAME = GALAXY_FRAME
export const MAX_LOCAL_ZOOM = 32
const TARGET_COVERAGE = 0.5
export interface ChartFocus {
  readonly system: SystemId | null
  readonly revision: number
  /** Body to centre and fit for an explicit map reveal. */
  readonly target?: string
  /** Tab navigation restores the previous camera when the destination has been viewed. */
  readonly restore?: boolean
  /** Explicit view-button focus; omitted uses the local system diagram. */
  readonly view?: 'galaxy' | 'system'
}
export interface ChartLandmark extends CameraPoint {
  /** Longest displayed dimension in unscaled system coordinates. */
  readonly extent: number
}
export interface ChartContext {
  readonly system: SystemId
  readonly view: 'galaxy' | 'system'
}
export const systemPosition = (system: SystemId, world = DEFAULT_WORLD) => {
  const entry = galaxyCatalog(world).byId.get(system) ?? galaxyCatalog(world).systems[0]
  return {x: entry.x * MAP_FRAME.width, y: entry.y * MAP_FRAME.height}
}
const centerSystem = (point: CameraPoint, zoom: number): CameraView => ({
  scale: zoom,
  x: (MAP_FRAME.width / 2 - point.x) * zoom,
  y: (MAP_FRAME.height / 2 - point.y) * zoom,
})
/** Fits the orbital extent without crossing into the galaxy view. */
export const overviewCamera = (system: SystemId, world: StellarLayoutSource): CameraView =>
  centerSystem(systemPosition(system, world), systemLayout(world, system).overview)

/** Fits a body's rendered extent in the short edge of the map's visible frame. */
export const targetCamera = (
  system: SystemId,
  world: StellarLayoutSource,
  target: ChartLandmark,
  shortEdge: number,
): CameraView => {
  const {end, scale, zoom} = systemLayout(world, system)
  const fitted = (shortEdge * TARGET_COVERAGE) / (target.extent * scale)
  const star = systemPosition(system, world)
  return centerSystem(
    {
      x: star.x + (target.x - MAP_FRAME.width / 2) * scale,
      y: star.y + (target.y - MAP_FRAME.height / 2) * scale,
    },
    Math.min(zoom * MAX_LOCAL_ZOOM, Math.max(end, fitted)),
  )
}

/** Centres the system, a named stellar host, or a local chart position. */
export const focusedCamera = (
  system: SystemId | null,
  world: StellarLayoutSource = DEFAULT_WORLD,
  landmark?: string | CameraPoint,
): CameraView => {
  if (system === null) {
    return {scale: 1, x: 0, y: 0}
  }
  const {zoom, scale} = systemLayout(world, system)
  const center = centerSystem(systemPosition(system, world), zoom)
  const target =
    typeof landmark === 'string'
      ? stellarLayout(world, system).find((body) => body.body.id === landmark)
      : landmark
  return {
    scale: center.scale,
    x: center.x - ((target?.x ?? MAP_FRAME.width / 2) - MAP_FRAME.width / 2) * scale * zoom,
    y: center.y - ((target?.y ?? MAP_FRAME.height / 2) - MAP_FRAME.height / 2) * scale * zoom,
  }
}
export const chartContext = (
  camera: CameraView,
  world = DEFAULT_WORLD,
  point: CameraPoint = {x: 0, y: 0},
  anchor?: SystemId,
): ChartContext => {
  const x = MAP_FRAME.width / 2 + (point.x - camera.x) / camera.scale
  const y = MAP_FRAME.height / 2 + (point.y - camera.y) / camera.scale
  const catalog = galaxyCatalog(world)
  const nearest = anchor === undefined ? catalog.nearest(x, y) : catalog.byId.get(anchor)
  return {
    system: nearest?.id ?? galaxyCatalog(world).systems[0].id,
    view:
      nearest !== undefined && camera.scale >= systemLayout(world, nearest.id).enter
        ? 'system'
        : 'galaxy',
  }
}
