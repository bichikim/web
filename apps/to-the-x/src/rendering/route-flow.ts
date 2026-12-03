import {themeColorNumber} from '../theme/theme'
import type {Graphics} from 'pixi.js'
import {GALAXY_FRAME, galaxyCatalog} from '../game/generation/galaxy'
import {currentSystem} from '../game/state'
import type {GameState, SystemId} from '../game/types'
import {warpReach} from '../game/warp-reach'
import {type ChartViewport, projectPoint} from './chart-viewport'
import {lineSegments} from './line-segments'

const FLOW = {gap: 24, halfWidth: 3, length: 6, margin: 12, speed: 0.035}
const STROKE_WIDTH = 1.5
interface FlowViewport extends ChartViewport {
  /** Accumulated frame time in milliseconds for the route's scrolling phase. */
  readonly elapsed: number
}
/** Draws screen-sized chevrons flowing from the current system toward the selected destination. */
export const drawRouteFlow = (
  state: GameState,
  selected: SystemId,
  graphic: Graphics,
  viewport: FlowViewport,
): boolean => {
  graphic.clear()
  const catalog = galaxyCatalog(state)
  const origin = currentSystem(state)
  const source = origin === null ? undefined : catalog.byId.get(origin)
  const target = catalog.byId.get(selected)
  if (source === undefined || target === undefined || origin === selected) {
    return false
  }
  const {elapsed, fit, view} = viewport
  const from = projectPoint(
    {x: source.x * GALAXY_FRAME.width, y: source.y * GALAXY_FRAME.height},
    view,
  )
  const to = projectPoint(
    {x: target.x * GALAXY_FRAME.width, y: target.y * GALAXY_FRAME.height},
    view,
  )
  const length = Math.hypot(to.x - from.x, to.y - from.y)
  const reach = warpReach(state, selected)
  const reachableLength = length * reach.fraction
  if (reachableLength * fit < FLOW.margin * 2) {
    return false
  }
  const unit = {x: (to.x - from.x) / length, y: (to.y - from.y) / length}
  const offset = (FLOW.margin + ((elapsed * FLOW.speed) % FLOW.gap)) / fit
  const start = {x: from.x + unit.x * offset, y: from.y + unit.y * offset}
  const endDistance = reachableLength - FLOW.margin / fit
  const end = {x: from.x + unit.x * endDistance, y: from.y + unit.y * endDistance}
  const bounds = {
    bottom: (GALAXY_FRAME.height + viewport.height / fit) / 2,
    left: (GALAXY_FRAME.width - viewport.width / fit) / 2,
    right: (GALAXY_FRAME.width + viewport.width / fit) / 2,
    top: (GALAXY_FRAME.height - viewport.height / fit) / 2,
  }
  const visible = lineSegments(from, end, bounds).length > 0
  if (!visible || offset >= endDistance) {
    return visible
  }
  const segments = lineSegments(start, end, bounds, {dash: 1 / fit, gap: (FLOW.gap - 1) / fit})
  for (const {from: tip} of segments) {
    const base = {x: tip.x - (unit.x * FLOW.length) / fit, y: tip.y - (unit.y * FLOW.length) / fit}
    const wing = {x: (-unit.y * FLOW.halfWidth) / fit, y: (unit.x * FLOW.halfWidth) / fit}
    graphic
      .moveTo(base.x + wing.x, base.y + wing.y)
      .lineTo(tip.x, tip.y)
      .lineTo(base.x - wing.x, base.y - wing.y)
      .stroke({color: themeColorNumber('signal'), width: STROKE_WIDTH / fit})
  }
  return visible
}
