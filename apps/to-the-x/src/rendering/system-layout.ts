import {GALAXY_FRAME, galaxyCatalog, type GalaxyCatalog} from '../game/generation/galaxy'
import {layoutSystemPlanets} from '../game/generation/system-layout'
import type {SystemId} from '../game/types'
import {SYSTEM_DISPLAY} from './system-display'
export {SYSTEM_DISPLAY} from './system-display'
import {stellarLayout, type StellarLayoutSource} from './stellar-layout'
const MAX_FOOTPRINT = 0.002
const SEPARATION_RATIO = 0.01
const MIN_SEPARATION = 1e-12
const FIT = 1.25
const TRANSITION = {end: 0.4, enter: 0.3, start: 0.15}
interface SystemScale {
  readonly scale: number
  readonly zoom: number
}
interface SystemLayout extends SystemScale {
  readonly start: number
  readonly end: number
  readonly enter: number
  readonly overview: number
}
const FRAME_PADDING = 32
const cache = new WeakMap<GalaxyCatalog, Map<SystemId, SystemScale>>()
const transitionLayout = (
  layout: SystemScale,
  world: StellarLayoutSource,
  id: SystemId,
): SystemLayout => {
  const positions = layoutSystemPlanets(world, id, SYSTEM_DISPLAY)
  const stars = stellarLayout(world, id)
  const extent = Math.max(
    GALAXY_FRAME.height / 2,
    ...stars.map(
      (glyph) =>
        Math.hypot(glyph.x - GALAXY_FRAME.width / 2, glyph.y - GALAXY_FRAME.height / 2) +
        glyph.radius,
    ),
    ...positions.map(
      (position) =>
        Math.hypot(
          position.center.x - GALAXY_FRAME.width / 2,
          position.center.y - GALAXY_FRAME.height / 2,
        ) +
        position.distance +
        position.radius,
    ),
  )
  const reserve = Math.min(1, GALAXY_FRAME.width / (extent * 2))
  const scale = layout.scale * reserve
  const zoom = layout.zoom / reserve
  const overview = Math.min(zoom, (GALAXY_FRAME.height / 2 - FRAME_PADDING) / (extent * scale))
  return {
    end: overview * TRANSITION.end,
    enter: overview * TRANSITION.enter,
    overview,
    scale,
    start: overview * TRANSITION.start,
    zoom,
  }
}
/** Keeps the reference frame below 1% of the closest star gap and fades only after the full diagram fits. */
export const systemLayout = (world: StellarLayoutSource, id: SystemId): SystemLayout => {
  const catalog = galaxyCatalog(world)
  const layouts = cache.get(catalog) ?? new Map<SystemId, SystemScale>()
  cache.set(catalog, layouts)
  const existing = layouts.get(id)
  if (existing !== undefined) {
    return transitionLayout(existing, world, id)
  }
  const marker = catalog.byId.get(id) ?? catalog.systems[0]
  const x = marker.x * GALAXY_FRAME.width
  const y = marker.y * GALAXY_FRAME.height
  const neighbor = catalog.nearest(x, y, undefined, marker.id)
  const distance =
    neighbor === undefined
      ? 1
      : Math.hypot(neighbor.x * GALAXY_FRAME.width - x, neighbor.y * GALAXY_FRAME.height - y)
  const scale =
    Math.min(MAX_FOOTPRINT, Math.max(MIN_SEPARATION, distance) * SEPARATION_RATIO) /
    GALAXY_FRAME.width
  const zoom = FIT / scale
  const layout = {scale, zoom}
  layouts.set(id, layout)
  return transitionLayout(layout, world, id)
}
