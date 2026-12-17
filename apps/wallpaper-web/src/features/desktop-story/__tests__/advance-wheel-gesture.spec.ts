import {expect, test} from 'vitest'
import {advanceWheelGesture, INITIAL_WHEEL_GESTURE} from '../advance-wheel-gesture'

const steps = (samples: ReadonlyArray<readonly [deltaY: number, timeStamp: number]>) => {
  let wheel = INITIAL_WHEEL_GESTURE
  return samples.map(([deltaY, timeStamp]) => {
    const {state, step} = advanceWheelGesture(wheel, {deltaY, timeStamp, transitioning: false})
    wheel = state
    return step
  })
}

test('should accumulate exactly 28 pixels and consume the remaining same-direction motion', () => {
  expect(
    steps([
      [12, 0],
      [15, 20],
      [1, 40],
      [100, 60],
      [-28, 80],
    ]),
  ).toEqual([null, null, 1, null, -1])
})

test.each([
  {step: null, tailDuration: 119},
  {step: 1, tailDuration: 120},
])('should return $step after a $tailDuration ms weak tail', ({step, tailDuration}) => {
  expect(
    steps([
      [28, 0],
      [4, 40],
      [28, 40 + tailDuration],
    ]),
  ).toEqual([1, null, step])
})

test('should preserve a new flick through weak samples close to the latest rise', () => {
  expect(
    steps([
      [28, 0],
      [4, 40],
      [8, 160],
      [2, 200],
      [11, 240],
      [2, 280],
      [9, 320],
    ]),
  ).toEqual([1, null, null, null, null, null, 1])
})

test('should discard pending distance when rises are 120 ms apart', () => {
  expect(
    steps([
      [28, 0],
      [4, 40],
      [8, 160],
      [11, 280],
      [9, 320],
      [8, 360],
    ]),
  ).toEqual([1, null, null, null, null, 1])
})

test('should consume a gesture during a transition without requesting a chapter', () => {
  const first = advanceWheelGesture(INITIAL_WHEEL_GESTURE, {
    deltaY: 14,
    timeStamp: 0,
    transitioning: true,
  })
  expect(first.step).toBeNull()
  const consumed = advanceWheelGesture(first.state, {
    deltaY: 14,
    timeStamp: 20,
    transitioning: true,
  })
  expect(consumed.step).toBeNull()
  const tail = advanceWheelGesture(consumed.state, {
    deltaY: 80,
    timeStamp: 40,
    transitioning: false,
  })
  expect(tail.step).toBeNull()
  const reverse = advanceWheelGesture(tail.state, {
    deltaY: -28,
    timeStamp: 80,
    transitioning: false,
  })
  expect(reverse.step).toBe(-1)
})

test('should accumulate only fresh wheel distance after the transition ends', () => {
  const covered = advanceWheelGesture(INITIAL_WHEEL_GESTURE, {
    deltaY: 20,
    timeStamp: 0,
    transitioning: true,
  })
  const fresh = advanceWheelGesture(covered.state, {deltaY: 8, timeStamp: 40, transitioning: false})
  expect(fresh.step).toBeNull()
  const next = advanceWheelGesture(fresh.state, {deltaY: 20, timeStamp: 80, transitioning: false})
  expect(next.step).toBe(1)
})
