export const STORY_GESTURE_DISTANCE = 28
const WHEEL_TAIL_DISTANCE = 4
const WHEEL_TAIL_DURATION_MS = 120

interface WheelGestureState {
  readonly direction: number
  readonly distance: number
  readonly inputDuringTransition: boolean
  readonly riseAt: number | null
  readonly tailStartedAt: number | null
}

interface WheelGestureInput {
  readonly deltaY: number
  readonly timeStamp: number
  readonly transitioning: boolean
}

interface WheelGestureResult {
  readonly state: WheelGestureState
  readonly step: number | null
}

export const INITIAL_WHEEL_GESTURE: WheelGestureState = {
  direction: 0,
  distance: 0,
  inputDuringTransition: false,
  riseAt: null,
  tailStartedAt: null,
}

export const advanceWheelGesture = (
  state: WheelGestureState,
  {deltaY, timeStamp, transitioning}: WheelGestureInput,
): WheelGestureResult => {
  const {direction, tailStartedAt} = state
  const sameDirection = Math.sign(deltaY) === direction
  const expired = state.riseAt !== null && timeStamp - state.riseAt >= WHEEL_TAIL_DURATION_MS
  // Keep the consumed direction when dropping partial distance at the transition boundary.
  const resetDistance = expired || state.inputDuringTransition !== transitioning
  const riseAt = resetDistance ? null : state.riseAt
  const distance = resetDistance ? 0 : state.distance

  if (sameDirection && Math.abs(deltaY) <= WHEEL_TAIL_DISTANCE) {
    return {
      state: {
        direction,
        distance: riseAt === null ? 0 : distance,
        inputDuringTransition: transitioning,
        riseAt,
        tailStartedAt: tailStartedAt ?? timeStamp,
      },
      step: null,
    }
  }

  // A new flick can start while the trackpad is still sending a weak momentum tail.
  const continuing =
    sameDirection && (tailStartedAt === null || timeStamp - tailStartedAt < WHEEL_TAIL_DURATION_MS)
  if (continuing || (direction !== 0 && transitioning)) {
    return {state: {...INITIAL_WHEEL_GESTURE, direction}, step: null}
  }

  const nextDistance = distance + deltaY
  if (Math.abs(nextDistance) < STORY_GESTURE_DISTANCE) {
    return {
      state: {
        direction,
        distance: nextDistance,
        inputDuringTransition: transitioning,
        riseAt: sameDirection ? timeStamp : riseAt,
        tailStartedAt,
      },
      step: null,
    }
  }

  const nextDirection = Math.sign(nextDistance)
  return {
    state: {...INITIAL_WHEEL_GESTURE, direction: nextDirection},
    step: transitioning ? null : nextDirection,
  }
}
