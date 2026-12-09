const GESTURE_GAP = 180
const GESTURE_TRAVEL = 0.8
const GESTURE_GAIN = 3
const TRANSITION_GAIN = 7
const MAXIMUM_FACTOR = 4
const MAXIMUM_STEP = Math.log(MAXIMUM_FACTOR)

export interface ZoomRange {
  /** Scale where nearby stars are visible and precision zoom resumes. */
  readonly start: number
  /** Scale where the local system becomes visible and precision zoom resumes. */
  readonly end: number
}
export interface ZoomGesture {
  readonly direction: number
  readonly time: number
  readonly travel: number
}
export interface ZoomMotionOptions {
  /** Requested multiplicative zoom change before acceleration. */
  readonly factor: number
  /** Current camera scale; world positions are not changed. */
  readonly scale: number
  /** Input time in milliseconds, using the same clock for a gesture. */
  readonly time: number
  /** Previous input state; omitted starts a new gesture. */
  readonly previous?: ZoomGesture | null
  /** Scale interval with little visible detail; omitted disables interval acceleration. */
  readonly range?: ZoomRange
}
interface ZoomMotion {
  readonly gesture: ZoomGesture | null
  readonly scale: number
}
const transitionGain = (scale: number, range?: ZoomRange) => {
  if (range === undefined || range.start <= 0 || range.end <= range.start) {
    return 1
  }
  const progress = Math.log(scale / range.start) / Math.log(range.end / range.start)
  return progress > 0 && progress < 1 ? 1 + TRANSITION_GAIN * Math.sin(Math.PI * progress) ** 2 : 1
}
/** Accelerates repeated input and low-detail scale intervals, without inertia after input ends. */
export const zoomMotion = (options: ZoomMotionOptions): ZoomMotion => {
  const {factor, scale, time, previous, range} = options
  if (!Number.isFinite(factor) || factor <= 0 || factor === 1) {
    return {gesture: previous ?? null, scale}
  }
  const delta = Math.log(factor)
  const direction = Math.sign(delta)
  const ongoing =
    previous !== undefined &&
    previous !== null &&
    previous.direction === direction &&
    time >= previous.time &&
    time - previous.time <= GESTURE_GAP
  const travel = ongoing ? previous.travel * Math.exp(-(time - previous.time) / GESTURE_GAP) : 0
  const gain = 1 + GESTURE_GAIN * Math.min(1, travel / GESTURE_TRAVEL)
  const step = Math.max(
    -MAXIMUM_STEP,
    Math.min(MAXIMUM_STEP, delta * gain * transitionGain(scale, range)),
  )
  const next = scale * Math.exp(step)
  const bounded =
    range !== undefined && scale > range.start && scale < range.end
      ? Math.max(range.start, Math.min(range.end, next))
      : next
  return {
    gesture: {direction, time, travel: Math.min(GESTURE_TRAVEL, travel + Math.abs(delta))},
    scale: bounded,
  }
}
