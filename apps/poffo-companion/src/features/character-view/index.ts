import {type Accessor, createEffect, createSignal, type JSX, on, onCleanup} from 'solid-js'
import type {PuppetControls} from '@winter-love/poffo-player'
import {TOUCH_DRAG_THRESHOLD} from '@winter-love/poffo-player/touch/types'

export {stageAndroidPacket} from './stage-android-packet'
export {useCharacterActions} from './use-character-actions'

interface Point {
  readonly x: number
  readonly y: number
}
interface Placement extends Point {
  readonly scale: number
}
interface Gesture {
  readonly center: Point
  readonly distance: number
  readonly first: Point
  readonly second: Point
}

type CharacterTouch = Pick<PuppetControls, 'start' | 'move' | 'finish' | 'cancel' | 'lostCapture'>
type PointerHandler = JSX.EventHandler<HTMLElement, PointerEvent>
type TouchHandler = JSX.EventHandler<HTMLElement, TouchEvent>

const MINIMUM_SCALE = 1
const MAXIMUM_SCALE = 6
export const DEFAULT_CHARACTER_SCALE = 1.25
const DEFAULT_SCALE_TOLERANCE = 0.000001
const DEFAULT_PLACEMENT: Placement = {scale: DEFAULT_CHARACTER_SCALE, x: 0, y: 0}
const storageKey = (character: string) => `poffo-companion:placement:${character}`

const readPlacement = (character: string | undefined): Placement => {
  if (character === undefined) {
    return DEFAULT_PLACEMENT
  }
  try {
    const saved = localStorage.getItem(storageKey(character))
    if (saved !== null) {
      const value: unknown = JSON.parse(saved)
      if (
        typeof value === 'object' &&
        value !== null &&
        'x' in value &&
        typeof value.x === 'number' &&
        Number.isFinite(value.x) &&
        'y' in value &&
        typeof value.y === 'number' &&
        Number.isFinite(value.y) &&
        'scale' in value &&
        typeof value.scale === 'number' &&
        value.scale > 0 &&
        value.scale <= MAXIMUM_SCALE
      ) {
        return {scale: Math.max(MINIMUM_SCALE, value.scale), x: value.x, y: value.y}
      }
    }
  } catch {
    return DEFAULT_PLACEMENT
  }
  return DEFAULT_PLACEMENT
}

const clamp = (value: number, minimum: number, maximum: number) =>
  Math.min(maximum, Math.max(minimum, value))

const measureGesture = ({currentTarget, touches}: Parameters<TouchHandler>[0]): Gesture | null => {
  const stageTouches = Array.from(touches).filter(
    ({target}) => target instanceof Node && currentTarget.contains(target),
  )
  const [first, second] = stageTouches.sort((left, right) => left.identifier - right.identifier)
  if (stageTouches.length !== 2 || first === undefined || second === undefined) {
    return null
  }
  return {
    center: {x: (first.clientX + second.clientX) / 2, y: (first.clientY + second.clientY) / 2},
    distance: Math.hypot(first.clientX - second.clientX, first.clientY - second.clientY),
    first: {x: first.clientX, y: first.clientY},
    second: {x: second.clientX, y: second.clientY},
  }
}

const updatePlacement = (
  placement: Placement,
  bounds: DOMRectReadOnly,
  previous: Gesture,
  next: Gesture,
): Placement => {
  const measuredScale = clamp(
    (placement.scale * next.distance) / Math.max(1, previous.distance),
    MINIMUM_SCALE,
    MAXIMUM_SCALE,
  )
  const scale =
    Math.abs(measuredScale - DEFAULT_CHARACTER_SCALE) < DEFAULT_SCALE_TOLERANCE
      ? DEFAULT_CHARACTER_SCALE
      : measuredScale
  const ratio = scale / placement.scale
  const centerX = bounds.left + bounds.width / 2
  const centerY = bounds.top + bounds.height / 2
  const limitX = (bounds.width * scale) / 2
  const limitY = (bounds.height * scale) / 2
  return {
    scale,
    x: clamp(
      next.center.x - centerX + ratio * (centerX + placement.x - previous.center.x),
      -limitX,
      limitX,
    ),
    y: clamp(
      next.center.y - centerY + ratio * (centerY + placement.y - previous.center.y),
      -limitY,
      limitY,
    ),
  }
}

const moved = (from: Point, to: Point) => from.x !== to.x || from.y !== to.y

const createGestureFrames = (
  apply: (previous: Gesture, next: Gesture, bounds: DOMRectReadOnly) => void,
) => {
  let baseline: Gesture | null = null
  let pending: {readonly gesture: Gesture; readonly target: HTMLElement} | undefined
  let frame: number | undefined
  const cancel = () => {
    if (frame !== undefined) {
      cancelAnimationFrame(frame)
      frame = undefined
    }
  }
  const flush = () => {
    cancel()
    const next = pending
    pending = undefined
    if (baseline !== null && next !== undefined) {
      apply(baseline, next.gesture, next.target.getBoundingClientRect())
      baseline = next.gesture
    }
  }
  return {
    clear() {
      cancel()
      baseline = null
      pending = undefined
    },
    flush,
    move(gesture: Gesture, target: HTMLElement) {
      if (baseline === null) {
        baseline = gesture
        return
      }
      pending = {gesture, target}
      frame ??= requestAnimationFrame(() => {
        frame = undefined
        const next = pending?.gesture
        if (
          baseline !== null &&
          next !== undefined &&
          moved(baseline.first, next.first) !== moved(baseline.second, next.second)
        ) {
          // Give a second touch report one paint to catch up before treating it as a pinch.
          frame = requestAnimationFrame(flush)
        } else {
          flush()
        }
      })
    },
    rebase(gesture: Gesture | null) {
      flush()
      baseline = gesture
    },
  }
}

export const useCharacterView = (
  touch: Accessor<CharacterTouch>,
  character: Accessor<string | undefined> = () => undefined,
) => {
  const [placement, setPlacement] = createSignal(readPlacement(character()))
  const [positioning, setPositioning] = createSignal(false)
  const pointers = new Set<number>()
  let pendingTouch: PointerEvent | undefined
  let gestureOrigin: Placement | undefined
  const gestures = createGestureFrames((previous, next, bounds) =>
    setPlacement((value) => updatePlacement(value, bounds, previous, next)),
  )
  onCleanup(gestures.clear)

  createEffect(
    on(
      character,
      (id) => {
        pointers.clear()
        gestures.clear()
        gestureOrigin = undefined
        pendingTouch = undefined
        setPositioning(false)
        setPlacement(readPlacement(id))
      },
      {defer: true},
    ),
  )

  const beginSingleTouch = (pointerId: number) => {
    if (pendingTouch?.pointerId === pointerId) {
      const origin = pendingTouch
      pendingTouch = undefined
      gestureOrigin = placement()
      touch().start(origin, {capturePointer: false})
    }
  }

  const handleStart: PointerHandler = (event) => {
    if (event.pointerType !== 'touch') {
      touch().start(event)
      return
    }
    pointers.add(event.pointerId)
    event.currentTarget.setPointerCapture(event.pointerId)
    if (pointers.size === 2 && !positioning()) {
      pendingTouch = undefined
      setPositioning(true)
      touch().cancel()
    }
    if (!positioning()) {
      pendingTouch = event
    }
  }
  const handleMove: PointerHandler = (event) => {
    if (!pointers.has(event.pointerId)) {
      touch().move(event)
      return
    }
    if (!positioning()) {
      const origin = pendingTouch
      if (
        origin?.pointerId === event.pointerId &&
        Math.hypot(event.clientX - origin.clientX, event.clientY - origin.clientY) >
          TOUCH_DRAG_THRESHOLD
      ) {
        beginSingleTouch(event.pointerId)
      }
      touch().move(event)
    }
  }
  const handleGestureChange: TouchHandler = (event) => {
    gestures.rebase(measureGesture(event))
  }
  const handleGestureMove: TouchHandler = (event) => {
    const next = measureGesture(event)
    if (positioning() && next !== null) {
      gestures.move(next, event.currentTarget)
    }
  }
  const endPositioning = (event: PointerEvent) => {
    const tracked = pointers.delete(event.pointerId)
    if (!tracked || !positioning()) {
      return false
    }
    gestures.flush()
    if (pointers.size === 0) {
      const id = character()
      const next = placement()
      if (id !== undefined && next !== gestureOrigin) {
        try {
          localStorage.setItem(storageKey(id), JSON.stringify(next))
        } catch (cause) {
          console.warn('Could not save the character placement', cause)
        }
      }
      gestureOrigin = undefined
      setPositioning(false)
    }
    return true
  }
  const handleFinish: PointerHandler = (event) => {
    if (!endPositioning(event)) {
      beginSingleTouch(event.pointerId)
      touch().finish(event)
    }
  }
  const handleCancel: PointerHandler = (event) => {
    if (!endPositioning(event)) {
      pendingTouch = undefined
      touch().cancel()
    }
  }
  const handleLostCapture: PointerHandler = (event) => {
    if (!endPositioning(event)) {
      pendingTouch = undefined
      touch().lostCapture()
    }
  }

  return {
    handleCancel,
    handleFinish,
    handleGestureChange,
    handleGestureMove,
    handleLostCapture,
    handleMove,
    handleStart,
    placement,
    positioning,
  }
}
