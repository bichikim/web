import {type Accessor, createSignal, onCleanup} from 'solid-js'

const MAX_PITCH = 1.45
const DRAG_SPEED = 0.009
const DRAG_THRESHOLD = 5
const FOCUS_DURATION = 300
const KEY_STEP = 0.16
const ARROWS = new Map([
  ['ArrowDown', {pitch: -KEY_STEP, yaw: 0}],
  ['ArrowLeft', {pitch: 0, yaw: -KEY_STEP}],
  ['ArrowRight', {pitch: 0, yaw: KEY_STEP}],
  ['ArrowUp', {pitch: KEY_STEP, yaw: 0}],
])

type PreviewPointer = PointerEvent & {currentTarget: HTMLDivElement}

export interface PreviewAngle {
  readonly pitch: number
  readonly yaw: number
}
interface PreviewOrbitOptions {
  /** Starting orbit, with the camera looking straight ahead when omitted. */
  readonly initial?: PreviewAngle
  /** Receives each visible angle from rotation or animated focus. */
  readonly onAngleChange?: (angle: PreviewAngle) => void
  /** Handles click-like pointer input when provided. */
  readonly onTap?: () => void
}

export const usePreviewOrbit = (enabled: Accessor<boolean>, options: PreviewOrbitOptions = {}) => {
  const [angle, setAngle] = createSignal(options.initial ?? {pitch: 0, yaw: 0})
  const [dragging, setDragging] = createSignal(false)
  let pointer: {id: number; moved: boolean; x: number; y: number} | undefined
  let frame: number | undefined
  const stop = () => {
    if (frame !== undefined) {
      cancelAnimationFrame(frame)
      frame = undefined
    }
  }
  onCleanup(stop)
  const update = (next: PreviewAngle) => {
    setAngle(next)
    options.onAngleChange?.(next)
  }
  const rotate = (pitch: number, yaw: number) => {
    const prior = angle()
    update({
      pitch: Math.max(-MAX_PITCH, Math.min(MAX_PITCH, prior.pitch + pitch)),
      yaw: prior.yaw + yaw,
    })
  }
  const handleDown = (event: PreviewPointer) => {
    if (enabled() && event.button === 0 && pointer === undefined) {
      stop()
      pointer = {id: event.pointerId, moved: false, x: event.clientX, y: event.clientY}
      setDragging(true)
      event.currentTarget.setPointerCapture(event.pointerId)
    }
  }
  const handleMove = (event: PreviewPointer) => {
    if (enabled() && pointer?.id === event.pointerId) {
      const x = event.clientX - pointer.x
      const y = event.clientY - pointer.y
      if (options.onTap !== undefined && !pointer.moved && Math.hypot(x, y) < DRAG_THRESHOLD) {
        return
      }
      rotate(y * DRAG_SPEED, -x * DRAG_SPEED)
      pointer = {...pointer, moved: true, x: event.clientX, y: event.clientY}
    }
  }
  const handleEnd = (event: PreviewPointer) => {
    if (pointer?.id === event.pointerId) {
      pointer = undefined
      setDragging(false)
    }
  }
  const handleUp = (event: PreviewPointer) => {
    const tap =
      enabled() &&
      pointer?.id === event.pointerId &&
      !pointer.moved &&
      Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) < DRAG_THRESHOLD
    handleEnd(event)
    if (tap) {
      options.onTap?.()
    }
  }
  const handleKey = (event: KeyboardEvent) => {
    const step = ARROWS.get(event.key)
    if (enabled() && step !== undefined) {
      event.preventDefault()
      stop()
      rotate(step.pitch, step.yaw)
    }
  }
  const reset = (next: PreviewAngle) => {
    stop()
    setAngle({...next, pitch: Math.max(-MAX_PITCH, Math.min(MAX_PITCH, next.pitch))})
  }
  const focus = (next: PreviewAngle) => {
    stop()
    if (globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      reset(next)
      options.onAngleChange?.(angle())
      return
    }
    const from = angle()
    const pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, next.pitch))
    const relativeYaw = next.yaw - from.yaw
    const yaw = Math.atan2(Math.sin(relativeYaw), Math.cos(relativeYaw))
    let started: number | undefined
    const animate = (time: number) => {
      started ??= time
      const progress = Math.min(1, (time - started) / FOCUS_DURATION)
      const eased = progress * (2 - progress)
      update({pitch: from.pitch + (pitch - from.pitch) * eased, yaw: from.yaw + yaw * eased})
      frame = progress < 1 ? requestAnimationFrame(animate) : undefined
    }
    frame = requestAnimationFrame(animate)
  }
  return {
    angle,
    dragging,
    focus,
    onKeyDown: handleKey,
    onLostPointerCapture: handleEnd,
    onPointerCancel: handleEnd,
    onPointerDown: handleDown,
    onPointerMove: handleMove,
    onPointerUp: handleUp,
    reset,
  }
}
