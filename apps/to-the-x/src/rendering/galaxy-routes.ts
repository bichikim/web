import type {Graphics} from 'pixi.js'
import {GALAXY_FRAME, galaxyCatalog} from '../game/generation/galaxy'
import {currentSystem} from '../game/state'
import type {SystemId} from '../game/types'
import {warpReach} from '../game/warp-reach'
import type {CameraPoint} from '../use-chart-camera'
import type {ChartOptions} from './chart'
import {type ChartViewport, projectPoint} from './chart-viewport'
import {lineSegments} from './line-segments'
import {themeColorNumber} from '../theme/theme'

const DASH_LENGTH = 6
const DASH_GAP = 5
const LIMIT_SIZE = 5
/** Draws the reachable segment, dashed remainder and boundary tick without duplicating stored routes. */
export const drawGalaxyRoutes = (
  options: ChartOptions,
  selected: SystemId,
  routes: Graphics,
  viewport: ChartViewport,
): void => {
  const catalog = galaxyCatalog(options.state)
  const origin = currentSystem(options.state)
  const {fit, view} = viewport
  const bounds = {
    bottom: (GALAXY_FRAME.height + viewport.height / fit) / 2,
    left: (GALAXY_FRAME.width - viewport.width / fit) / 2,
    right: (GALAXY_FRAME.width + viewport.width / fit) / 2,
    top: (GALAXY_FRAME.height - viewport.height / fit) / 2,
  }
  const point = (id: SystemId) => {
    const marker = catalog.byId.get(id)
    return marker === undefined
      ? undefined
      : projectPoint({x: marker.x * GALAXY_FRAME.width, y: marker.y * GALAXY_FRAME.height}, view)
  }
  const line = (from: CameraPoint, to: CameraPoint, color: number, dashed = false) => {
    const pattern = dashed ? {dash: DASH_LENGTH / fit, gap: DASH_GAP / fit} : undefined
    for (const segment of lineSegments(from, to, bounds, pattern)) {
      routes.moveTo(segment.from.x, segment.from.y).lineTo(segment.to.x, segment.to.y)
    }
    routes.stroke({color, width: (dashed ? 1 : 2) / fit})
  }
  routes.clear()
  for (const route of options.state.routes) {
    const preview =
      (route.from === origin && route.to === selected) ||
      (route.to === origin && route.from === selected)
    const from = point(route.from)
    const to = point(route.to)
    if (!preview && from !== undefined && to !== undefined) {
      line(
        from,
        to,
        route.progress >= route.required ? themeColorNumber('signal') : themeColorNumber('line'),
      )
    }
  }
  const from = origin === null ? undefined : point(origin)
  const to = point(selected)
  if (from === undefined || to === undefined || origin === selected) {
    return
  }
  const reach = warpReach(options.state, selected)
  const boundary = {
    x: from.x + (to.x - from.x) * reach.fraction,
    y: from.y + (to.y - from.y) * reach.fraction,
  }
  line(from, boundary, themeColorNumber('signal'))
  if (reach.reachable) {
    return
  }
  line(boundary, to, themeColorNumber('error'), true)
  if (
    boundary.x < bounds.left ||
    boundary.x > bounds.right ||
    boundary.y < bounds.top ||
    boundary.y > bounds.bottom
  ) {
    return
  }
  const angle = Math.atan2(to.y - from.y, to.x - from.x)
  const tick = {x: (-Math.sin(angle) * LIMIT_SIZE) / fit, y: (Math.cos(angle) * LIMIT_SIZE) / fit}
  routes
    .moveTo(boundary.x - tick.x, boundary.y - tick.y)
    .lineTo(boundary.x + tick.x, boundary.y + tick.y)
    .stroke({color: themeColorNumber('error'), width: 2 / fit})
}
