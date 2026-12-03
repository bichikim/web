import {afterEach, expect, test, vi} from 'vitest'
import {createGpuClock} from '../create-clock'

afterEach(() => vi.unstubAllGlobals())

test('should preserve elapsed time when a running frame keeps the clock running', () => {
  let next: FrameRequestCallback | undefined
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    next = callback
    return 1
  })
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
  const clock = createGpuClock()
  const listener = vi.fn(() => clock.setRunning(true))
  clock.subscribeFrame(listener)
  next!(100)
  next!(134)
  expect(listener.mock.calls).toEqual([[0], [0.034]])
  clock.destroy()
})
