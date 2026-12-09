import type {GalaxyBounds} from '../game/generation/galaxy'
import type {CameraPoint} from '../use-chart-camera'

export interface LineSegment {
  readonly from: CameraPoint
  readonly to: CameraPoint
}
export interface LinePattern {
  /** Drawn length in the same coordinate units as the endpoints. */
  readonly dash: number
  /** Undrawn length between dashes in the same coordinate units. */
  readonly gap: number
}
/** Clips before creating dashes, bounding geometry by the viewport rather than the zoom level. */
export const lineSegments = (
  from: CameraPoint,
  to: CameraPoint,
  bounds: GalaxyBounds,
  pattern?: LinePattern,
): readonly LineSegment[] => {
  const delta = {x: to.x - from.x, y: to.y - from.y}
  const axes = [
    {delta: delta.x, lower: bounds.left, origin: from.x, upper: bounds.right},
    {delta: delta.y, lower: bounds.top, origin: from.y, upper: bounds.bottom},
  ]
  const interval = axes.reduce<readonly [number, number] | null>(
    (range, axis) => {
      if (range === null) {
        return null
      }
      if (axis.delta === 0) {
        return axis.origin >= axis.lower && axis.origin <= axis.upper ? range : null
      }
      const first = (axis.lower - axis.origin) / axis.delta
      const second = (axis.upper - axis.origin) / axis.delta
      const start = Math.max(range[0], Math.min(first, second))
      const end = Math.min(range[1], Math.max(first, second))
      return start <= end ? [start, end] : null
    },
    [0, 1],
  )
  if (interval === null || Math.hypot(delta.x, delta.y) === 0) {
    return []
  }
  const point = (ratio: number) => ({x: from.x + delta.x * ratio, y: from.y + delta.y * ratio})
  const [start, end] = interval
  if (pattern === undefined) {
    return [{from: point(start), to: point(end)}]
  }
  const length = Math.hypot(delta.x, delta.y)
  const period = pattern.dash + pattern.gap
  const first = Math.floor((start * length) / period)
  const last = Math.floor((end * length) / period)
  return Array.from({length: last - first + 1}, (_, index) => {
    const offset = (first + index) * period
    const lower = Math.max(start, offset / length)
    const upper = Math.min(end, (offset + pattern.dash) / length)
    return lower < upper ? [{from: point(lower), to: point(upper)}] : []
  }).flat()
}
