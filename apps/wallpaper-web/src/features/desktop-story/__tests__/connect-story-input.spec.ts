/** @vitest-environment jsdom */
import {waitFor} from '@solidjs/testing-library'
import {afterEach, beforeEach, expect, test, vi} from 'vitest'
import {gsap} from 'gsap'
import {Observer} from 'gsap/Observer'
import {connectStoryInput} from '../connect-story-input'

// Keep the real Observer event pipeline; control only browser frame delivery.
const frames = new Map<number, FrameRequestCallback>()
let frameId = 0
let disconnect: (() => void) | null = null

beforeEach(() => {
  frames.clear()
  frameId = 0
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    frameId += 1
    frames.set(frameId, callback)
    return frameId
  })
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id))
})

afterEach(() => {
  disconnect?.()
  disconnect = null
  gsap.ticker.sleep()
  document.body.replaceChildren()
  vi.unstubAllGlobals()
})

const flushFrames = () => {
  const pending = [...frames.values()]
  frames.clear()
  for (const callback of pending) {
    callback(0)
  }
}

const wheel = (deltaY: number, target: HTMLElement = document.body) => {
  target.dispatchEvent(new WheelEvent('wheel', {bubbles: true, cancelable: true, deltaY}))
  flushFrames()
}

const setup = async (initial = -1) => {
  let chapter = initial
  let transitioning = false
  const stage = document.createElement('div')
  document.body.append(stage)
  const request = vi.fn((destination: number) => {
    chapter = destination
    transitioning = true
  })
  disconnect = connectStoryInput({
    chapter: () => chapter,
    request,
    target: stage,
    transitioning: () => transitioning,
  })
  await waitFor(() => expect(Observer.getAll()).toHaveLength(2), {interval: 1})
  const wheelObserver = Observer.getAll().find((observer) => observer.vars.type === 'wheel')!
  const complete = () => {
    transitioning = false
  }
  const stopWheel = () => wheelObserver.vars.onStop!(wheelObserver)
  return {complete, request, stage, stopWheel}
}

test('should traverse each chapter with a separate wheel gesture and consume momentum', async () => {
  const input = await setup()
  for (const chapter of [0, 1, 2, 3, 4, 5]) {
    wheel(120)
    expect(input.request).toHaveBeenLastCalledWith(chapter)
    expect(input.request).toHaveBeenCalledTimes(chapter + 1)
    wheel(120)
    wheel(-120)
    expect(input.request).toHaveBeenCalledTimes(chapter + 1)
    input.complete()
    wheel(-12)
    wheel(35)
    expect(input.request).toHaveBeenCalledTimes(chapter + 1)
    input.stopWheel()
  }
  wheel(120)
  expect(input.request).toHaveBeenCalledTimes(6)
  input.stopWheel()
  for (const chapter of [4, 3, 2, 1, 0, -1]) {
    wheel(-120)
    expect(input.request).toHaveBeenLastCalledWith(chapter)
    input.complete()
    input.stopWheel()
  }
  expect(input.request).toHaveBeenCalledTimes(12)
})

test('should retain nested control scrolling while accepting wheel input over the character', async () => {
  const input = await setup()
  const character = document.createElement('button')
  character.setAttribute('data-character-drag', '')
  const canvas = document.createElement('canvas')
  character.append(canvas)
  input.stage.append(character)
  const popover = document.createElement('section')
  popover.setAttribute('popover', 'auto')
  input.stage.append(popover)
  wheel(120, popover)
  expect(input.request).not.toHaveBeenCalled()
  wheel(120, canvas)
  expect(input.request).toHaveBeenCalledExactlyOnceWith(0)
  input.complete()
  input.stopWheel()
  wheel(120, canvas)
  expect(input.request).toHaveBeenLastCalledWith(1)
})

test('should reset small wheel deltas after the gesture stops', async () => {
  const input = await setup()
  wheel(22)
  input.stopWheel()
  wheel(9)
  expect(input.request).not.toHaveBeenCalled()
  wheel(19)
  expect(input.request).toHaveBeenCalledExactlyOnceWith(0)
})

test('should consume a wheel gesture that crosses the threshold during a transition', async () => {
  const input = await setup()
  wheel(120)
  input.stopWheel()
  wheel(80)
  input.complete()
  wheel(45)
  expect(input.request).toHaveBeenCalledExactlyOnceWith(0)
  input.stopWheel()
  wheel(120)
  expect(input.request).toHaveBeenLastCalledWith(1)
})

const touch = (target: Element, index: number, y: number) => {
  const event = new MouseEvent(Observer.eventTypes[index]!, {
    bubbles: true,
    cancelable: true,
    clientX: 40,
    clientY: y,
  })
  Object.defineProperties(event, {
    changedTouches: {value: [{clientX: 40, clientY: y}]},
    pointerType: {value: 'touch'},
  })
  target.dispatchEvent(event)
  return event
}

test.each([
  '<button popovertarget="settings"><svg></svg></button>',
  '<a href="/download"><span>Download</span></a>',
  '<div role="button" tabindex="0"><span>Play</span></div>',
])('should leave touch gestures on nested controls to the browser: %s', async (markup) => {
  const input = await setup()
  input.stage.innerHTML = markup
  const target = input.stage.firstElementChild!.firstElementChild!
  touch(target, 0, 100)
  expect(Observer.getAll().find((observer) => observer.vars.type === 'touch')!.isPressed).toBe(
    false,
  )
  const move = touch(target, 1, 50)
  touch(target, 3, 50)
  expect(move.defaultPrevented).toBe(false)
  expect(input.request).not.toHaveBeenCalled()
})

test('should accept only one chapter per touch swipe on the stage background', async () => {
  const input = await setup()
  touch(input.stage, 0, 100)
  const move = touch(input.stage, 1, 50)
  flushFrames()
  expect(move.defaultPrevented).toBe(true)
  expect(input.request).toHaveBeenCalledExactlyOnceWith(0)
  input.complete()
  touch(input.stage, 1, 10)
  touch(input.stage, 3, 10)
  expect(input.request).toHaveBeenCalledExactlyOnceWith(0)
  touch(input.stage, 0, 100)
  touch(input.stage, 1, 50)
  touch(input.stage, 3, 50)
  expect(input.request).toHaveBeenLastCalledWith(1)
})
