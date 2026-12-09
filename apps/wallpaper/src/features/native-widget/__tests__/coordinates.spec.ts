import {expect, test, vi} from 'vitest'
import {createCoordinateReceiver} from '../coordinates'

test('reconstructs exact words across independent frame buffers and resets', () => {
  const receiver = createCoordinateReceiver()
  const first = new Uint32Array(4)
  const second = new Uint32Array(4)
  const initial = [0, 4, 0, 0x80000000, 0x7fc00001, 0]
  receiver.apply(new Uint32Array(initial), first.buffer)
  receiver.apply(new Uint32Array([0, 1, 13, 3, 1, 15]), second.buffer)
  expect([...first]).toEqual(initial.slice(2))
  expect([...second]).toEqual([13, 0x80000000, 0x7fc00001, 15])
  receiver.apply(new Uint32Array(), first.buffer)
  expect(first).toEqual(second)
  receiver.clear()
  expect(() => receiver.apply(new Uint32Array(), first.buffer)).toThrow('Missing initial')
})

test('should update a recycled frame without copying the complete mesh', () => {
  const receiver = createCoordinateReceiver()
  const recycled = new Uint32Array(4)
  receiver.apply(new Uint32Array([0, 4, 1, 2, 3, 4]), recycled.buffer)
  const set = vi.spyOn(Uint32Array.prototype, 'set')
  try {
    receiver.apply(new Uint32Array([2, 1, 9]), recycled.buffer)
    expect([...recycled]).toEqual([1, 2, 9, 4])
    expect(set).toHaveBeenCalledExactlyOnceWith(new Uint32Array([9]), 2)
  } finally {
    set.mockRestore()
  }
})

test('should keep the last valid frame when a delta ends in a truncated range', () => {
  const receiver = createCoordinateReceiver()
  const frame = new Uint32Array(3)
  receiver.apply(new Uint32Array([0, 3, 1, 2, 3]), frame.buffer)
  expect(() => receiver.apply(new Uint32Array([0, 1, 9, 2, 2, 8]), frame.buffer)).toThrow(
    'Incomplete native coordinate range',
  )
  expect([...frame]).toEqual([1, 2, 3])
})

test('should preserve the delta base when a full reply overwrites the recycled buffer', () => {
  const receiver = createCoordinateReceiver()
  const recycled = new Uint32Array(3)
  receiver.apply(new Uint32Array([0, 3, 1, 2, 3]), recycled.buffer)
  receiver.preserve(recycled.buffer)
  recycled.set([4, 5, 6])
  receiver.apply(new Uint32Array([0, 1, 9]), recycled.buffer)
  expect([...recycled]).toEqual([9, 2, 3])
})

test('should link only deltas produced within the same playback stream', () => {
  const receiver = createCoordinateReceiver()
  const destination = new ArrayBuffer(8)
  const initial = receiver.apply(new Uint32Array([0, 2, 5, 6]), destination)
  const ranges = new Uint32Array([0, 1, 9])
  const next = receiver.apply(ranges, destination)
  expect(initial.base).toBeUndefined()
  expect(next.base).toBe(initial.revision)
  expect(next.ranges).toBe(ranges)
  receiver.clear()
  const restarted = receiver.apply(new Uint32Array([0, 2, 5, 6]), destination)
  expect(restarted.base).toBeUndefined()
  expect(restarted.revision).not.toBe(next.revision)
})
