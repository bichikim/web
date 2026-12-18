import {expect, test} from 'vitest'
import {premultiplyPixelsInPlace} from '../premultiply-pixels'

test('should premultiply only the supplied view and reuse its buffer', () => {
  const storage = Uint8ClampedArray.of(7, 255, 127, 1, 128, 17, 23, 201, 0, 17, 23, 201, 255, 9)
  const input = storage.subarray(1, -1)
  const output = premultiplyPixelsInPlace(input)

  expect(output.buffer).toBe(input.buffer)
  expect(output.byteOffset).toBe(input.byteOffset)
  expect(output).toEqual(Uint8Array.of(128, 64, 1, 128, 0, 0, 0, 0, 17, 23, 201, 255))
  expect(storage[0]).toBe(7)
  expect(storage.at(-1)).toBe(9)
})

test('should round low alpha color channels to the nearest byte', () => {
  expect(premultiplyPixelsInPlace(Uint8ClampedArray.of(127, 128, 255, 1))).toEqual(
    Uint8Array.of(0, 1, 1, 1),
  )
})

test('should accept an empty pixel buffer and reject incomplete RGBA pixels', () => {
  expect(premultiplyPixelsInPlace(new Uint8ClampedArray())).toEqual(new Uint8Array())
  expect(() => premultiplyPixelsInPlace(Uint8ClampedArray.of(1, 2, 3))).toThrow(RangeError)
})
