/** @vitest-environment jsdom */
import {cleanup, renderHook} from '@solidjs/testing-library'
import {afterEach, expect, test, vi} from 'vitest'
import {DEFAULT_CHARACTER_SCALE, useCharacterView} from '..'

const setup = (character?: string) => {
  const touch = {
    cancel: vi.fn(),
    finish: vi.fn(),
    lostCapture: vi.fn(),
    move: vi.fn(),
    start: vi.fn(),
  }
  const {result} = renderHook(() =>
    useCharacterView(
      () => touch,
      () => character,
    ),
  )
  const stage = document.createElement('section')
  stage.setPointerCapture = vi.fn()
  vi.spyOn(stage, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 240, 240))
  const pointer = (id: number, x: number) =>
    Object.defineProperties(new MouseEvent('pointerdown', {clientX: x, clientY: 60}), {
      currentTarget: {value: stage},
      pointerId: {value: id},
      pointerType: {value: 'touch'},
      target: {value: stage},
    }) as Parameters<typeof result.handleStart>[0]
  const gesture = (...positions: number[]) =>
    Object.defineProperties(new Event('touchmove'), {
      currentTarget: {value: stage},
      touches: {value: positions.map((clientX) => ({clientX, clientY: 60, target: stage}))},
    }) as Parameters<typeof result.handleGestureMove>[0]
  return {gesture, pointer, touch, view: result}
}

const withFrames = () => {
  const frames = new Map<number, FrameRequestCallback>()
  let next = 0
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    next += 1
    frames.set(next, callback)
    return next
  })
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id))
  return () => {
    const pending = [...frames.values()]
    frames.clear()
    pending.forEach((callback) => callback(0))
  }
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

test('should allow zoom up to six times the fit size and restore it', () => {
  const character = 'zoom-test'
  const key = `poffo-companion:placement:${character}`
  try {
    const frame = withFrames()
    const {gesture, pointer, view} = setup(character)
    view.handleStart(pointer(1, 110))
    view.handleStart(pointer(2, 130))
    view.handleGestureChange(gesture(110, 130))
    view.handleGestureMove(gesture(40, 200))
    frame()
    expect(view.placement().scale).toBe(6)
    view.handleFinish(pointer(1, 40))
    view.handleFinish(pointer(2, 200))
    expect(setup(character).view.placement().scale).toBe(6)
  } finally {
    localStorage.removeItem(key)
  }
})

test('should pan beyond the unzoomed boundary when the character is enlarged', () => {
  const frame = withFrames()
  const {gesture, pointer, view} = setup()
  view.handleStart(pointer(1, 110))
  view.handleStart(pointer(2, 130))
  view.handleGestureChange(gesture(110, 130))
  view.handleGestureMove(gesture(40, 200))
  frame()
  view.handleGestureMove(gesture(80, 240))
  frame()
  view.handleFinish(pointer(1, 80))
  view.handleFinish(pointer(2, 240))

  view.handleStart(pointer(3, 30))
  view.handleStart(pointer(4, 90))
  view.handleGestureChange(gesture(30, 90))
  view.handleGestureMove(gesture(130, 190))
  frame()
  expect(view.placement()).toMatchObject({scale: 6, x: 140})
})

test('should keep the character size fixed while touch pointers report the same pan separately', () => {
  const frame = withFrames()
  const {gesture, pointer, view} = setup()
  view.handleStart(pointer(1, 40))
  view.handleStart(pointer(2, 100))
  view.handleGestureChange(gesture(40, 100))
  view.handleGestureMove(gesture(40, 127))
  frame()
  expect(view.placement().scale).toBe(DEFAULT_CHARACTER_SCALE)
  view.handleGestureMove(gesture(67, 127))
  frame()
  expect(view.placement()).toEqual({scale: DEFAULT_CHARACTER_SCALE, x: 27, y: 0})
})

test('should avoid starting model interaction when the second finger begins positioning', () => {
  const frame = withFrames()
  const {gesture, pointer, touch, view} = setup()
  view.handleStart(pointer(1, 30))
  view.handleMove(pointer(1, 31))
  view.handleStart(pointer(2, 60))
  view.handleGestureChange(gesture(31, 60))
  view.handleGestureMove(gesture(31, 80))
  frame()
  frame()
  expect(view.positioning()).toBe(true)
  expect(view.placement().scale).toBeGreaterThan(DEFAULT_CHARACTER_SCALE)
  view.handleFinish(pointer(1, 31))
  view.handleFinish(pointer(2, 80))
  expect(view.positioning()).toBe(false)
  expect(touch.start).not.toHaveBeenCalled()
  expect(touch.finish).not.toHaveBeenCalled()
})

test('should open a single-finger tap from its original point on release', () => {
  const {pointer, touch, view} = setup()
  const origin = pointer(1, 30)
  const release = pointer(1, 32)
  view.handleStart(origin)
  expect(touch.start).not.toHaveBeenCalled()
  view.handleFinish(release)
  expect(touch.start).toHaveBeenCalledExactlyOnceWith(origin, {capturePointer: false})
  expect(touch.finish).toHaveBeenCalledExactlyOnceWith(release)
})

test('should start a single-finger drag as soon as movement passes the drag threshold', () => {
  const {pointer, touch, view} = setup()
  const origin = pointer(1, 30)
  const moved = pointer(1, 40)
  view.handleStart(origin)
  view.handleMove(moved)
  expect(touch.start).toHaveBeenCalledExactlyOnceWith(origin, {capturePointer: false})
  expect(touch.move).toHaveBeenCalledExactlyOnceWith(moved)
})
