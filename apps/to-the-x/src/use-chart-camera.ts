import {type Accessor, createEffect, createMemo, createSignal, untrack} from 'solid-js'
import {type ZoomGesture, zoomMotion, type ZoomRange} from './zoom-motion'
const MIN_SCALE = 0.5
const MAX_SCALE = 8
const DRAG_THRESHOLD = 5
const INITIAL = {scale: 1, x: 0, y: 0} as const
export interface CameraPoint {
  readonly x: number
  readonly y: number
}
export interface CameraView extends CameraPoint {
  readonly scale: number
}
export interface UseChartCameraProps {
  readonly enabled: Accessor<boolean>
  readonly scope: Accessor<string>
  readonly initial?: Accessor<CameraView>
  readonly maximum?: number | Accessor<number>
  /** Low-detail scale interval for interactive zoom acceleration; omitted uses only gesture acceleration. */
  readonly zoomRange?: Accessor<ZoomRange>
  /** Resolves a nearby map object as the zoom anchor; omitted preserves the raw cursor or pinch midpoint. */
  readonly resolveAnchor?: (point: CameraPoint, view: CameraView) => CameraPoint
}
const zoomAt = (
  view: CameraView,
  factor: number,
  point: CameraPoint,
  maximum: number,
): CameraView => {
  if (!Number.isFinite(factor) || factor <= 0) {
    return view
  }
  const scale = Math.min(maximum, Math.max(MIN_SCALE, view.scale * factor))
  const ratio = scale / view.scale
  return {scale, x: point.x - (point.x - view.x) * ratio, y: point.y - (point.y - view.y) * ratio}
}
const pinch = (points: readonly CameraPoint[]) => ({
  distance: Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y),
  x: (points[0].x + points[1].x) / 2,
  y: (points[0].y + points[1].y) / 2,
})
export const useChartCamera = (props: UseChartCameraProps) => {
  const maximum = () =>
    typeof props.maximum === 'function' ? props.maximum() : (props.maximum ?? MAX_SCALE)
  const initialView = () => untrack(() => props.initial?.() ?? INITIAL)
  const [view, setView] = createSignal<CameraView>(initialView())
  const [dragging, setDragging] = createSignal(false)
  const pointers = new Map<number, CameraPoint>()
  let origin: CameraPoint = {x: 0, y: 0}
  let suppressed = false
  let gesture: ZoomGesture | null = null
  const scope = createMemo(props.scope)
  const clearGesture = () => {
    gesture = null
    pointers.clear()
    suppressed = false
    setDragging(false)
  }
  const reset = (next?: CameraView) => {
    clearGesture()
    setView(next ?? initialView())
  }
  createEffect(scope, () => reset(), {defer: true})
  createEffect(props.enabled, (enabled) => {
    if (!enabled) {
      clearGesture()
    }
  })
  const zoom = (factor: number, point: CameraPoint = {x: 0, y: 0}) => {
    if (props.enabled()) {
      const anchor = untrack(() => props.resolveAnchor?.(point, view())) ?? point
      setView((current) => zoomAt(current, factor, anchor, maximum()))
    }
  }
  const inputView = (current: CameraView, factor: number, point: CameraPoint) => {
    const {gesture: nextGesture, scale: nextScale} = zoomMotion({
      factor,
      previous: gesture,
      range: untrack(() => props.zoomRange?.()),
      scale: current.scale,
      time: Date.now(),
    })
    gesture = nextGesture
    return zoomAt(current, nextScale / current.scale, point, maximum())
  }
  const zoomInput = (factor: number, point: CameraPoint = {x: 0, y: 0}) => {
    if (props.enabled()) {
      const anchor = untrack(() => props.resolveAnchor?.(point, view())) ?? point
      setView((current) => inputView(current, factor, anchor))
    }
  }
  const begin = (pointer: number, point: CameraPoint): boolean => {
    if (!props.enabled() || pointers.size >= 2) {
      return false
    }
    if (pointers.size === 0) {
      gesture = null
      origin = point
      suppressed = false
      setDragging(false)
    } else {
      suppressed = true
      setDragging(true)
    }
    pointers.set(pointer, point)
    return true
  }
  const move = (pointer: number, point: CameraPoint, unitsPerPixel = 1): boolean => {
    const previous = pointers.get(pointer)
    if (!props.enabled() || previous === undefined) {
      return false
    }
    const before = [...pointers.values()]
    pointers.set(pointer, point)
    if (pointers.size === 2) {
      const from = pinch(before)
      const to = pinch([...pointers.values()])
      const anchor = untrack(() => props.resolveAnchor?.(from, view())) ?? from
      setView((current) => {
        const next = inputView(current, from.distance > 0 ? to.distance / from.distance : 1, anchor)
        return {...next, x: next.x + to.x - from.x, y: next.y + to.y - from.y}
      })
      return true
    }
    const active = dragging()
    if (
      active ||
      Math.hypot(point.x - origin.x, point.y - origin.y) >= DRAG_THRESHOLD * unitsPerPixel
    ) {
      const from = active ? previous : origin
      suppressed = true
      setDragging(true)
      setView((current) => ({
        ...current,
        x: current.x + point.x - from.x,
        y: current.y + point.y - from.y,
      }))
      return true
    }
    return false
  }
  const end = (pointer: number) => {
    pointers.delete(pointer)
    if (pointers.size === 0) {
      setDragging(false)
    }
  }
  return {
    begin,
    canSelect: () => !suppressed,
    dragging,
    end,
    move,
    pinching: () => pointers.size === 2,
    reset,
    view,
    zoom,
    zoomInput,
  }
}
