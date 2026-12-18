import {expect, test} from 'vitest'
import {createBufferClock} from '../create-buffer-clock'

test('should predict beyond 30fps when computation and refresh allow it', () => {
  const clock = createBufferClock(1000)
  clock.observeRefresh(1000 / 120)
  const first = clock.next(1000)
  const second = clock.next(1001)
  expect(first.time - 1000).toBeLessThan(1000 / 30)
  expect(second.deltaTime).toBeLessThan(1 / 30)
  expect(second.time).toBeGreaterThan(first.time)
})

test('should catch up to elapsed wall time rather than slow the motion when computation is late', () => {
  const clock = createBufferClock(0)
  const first = clock.next(0)
  const delayed = clock.next(200)
  expect(delayed.time).toBeGreaterThanOrEqual(200)
  expect((delayed.time - first.time) / 1000).toBe(delayed.deltaTime)
})

test('should retain increasing simulation timestamps while three frames are predicted ahead', () => {
  const clock = createBufferClock(0)
  const frames = [clock.next(0), clock.next(1), clock.next(2)]
  expect(frames[0]!.time).toBeLessThan(frames[1]!.time)
  expect(frames[1]!.time).toBeLessThan(frames[2]!.time)
  expect(frames.reduce((sum, frame) => sum + frame.deltaTime, 0)).toBeCloseTo(
    frames[2]!.time / 1000,
  )
})

test('should rebase discarded predictions while retaining display cadence', () => {
  const clock = createBufferClock(0)
  clock.observeRefresh(10)
  clock.next(100)
  clock.rebase(50)
  expect(clock.next(70)).toEqual({deltaTime: 0.03, time: 80})
})

test('should advance immediate input by elapsed time without accumulating a display interval per update', () => {
  const clock = createBufferClock(0)
  let elapsed = 0
  for (let now = 10; now <= 3000; now += 10) {
    const frame = clock.current(now)
    elapsed += frame.deltaTime
    expect(frame.time).toBe(now)
  }
  expect(elapsed).toBeCloseTo(3)
  expect(clock.next(3000).time).toBeCloseTo(3000 + 1000 / 60)
})

test('should pace predicted animation at the requested limit while keeping input immediate', () => {
  const clock = createBufferClock(0, 60)
  clock.observeRefresh(1000 / 120)
  const first = clock.next(0)
  expect(first.time).toBeCloseTo(1000 / 60)
  expect(clock.next(10).time).toBeCloseTo(2000 / 60)
  clock.rebase(0)
  expect(clock.current(6)).toEqual({deltaTime: 0.006, time: 6})
})

test('should apply a changed frame rate limit without resetting the observed display cadence', () => {
  let limit = 30
  const clock = createBufferClock(0, () => limit)
  clock.observeRefresh(1000 / 120)
  expect(clock.next(0).deltaTime).toBeCloseTo(1 / 30)
  limit = 120
  expect(clock.next(0).deltaTime).toBeCloseTo(1 / 120)
  limit = 60
  expect(clock.next(0).deltaTime).toBeCloseTo(1 / 60)
})
