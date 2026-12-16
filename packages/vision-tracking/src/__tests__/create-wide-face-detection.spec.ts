import {expect, test, vi} from 'vitest'
import {createWideFaceDetection} from '../create-wide-face-detection'

const frame = {close: vi.fn(), height: 240, width: 320}
const face = {height: 40, originX: 20, originY: 30, width: 40}

test('should keep the wide detector dormant while a face is found nearby', () => {
  const primary = vi.fn().mockReturnValue(face)
  const loadWide = vi.fn()
  const find = createWideFaceDetection(primary, loadWide)
  expect(find(frame, 100)).toBe(face)
  expect(find(frame, 200)).toBe(face)
  expect(loadWide).not.toHaveBeenCalled()
})

test('should follow a distant face and resume near tracking when the primary reacquires it', async () => {
  const primary = vi.fn().mockReturnValueOnce(null).mockReturnValueOnce(null).mockReturnValue(face)
  const wide = vi.fn().mockReturnValue(face)
  const prepared = Promise.resolve(wide)
  const loadWide = vi.fn().mockReturnValue(prepared)
  const find = createWideFaceDetection(primary, loadWide)

  expect(find(frame, 100)).toBeNull()
  await prepared
  expect(find(frame, 200)).toBe(face)
  expect(find(frame, 300)).toBe(face)
  expect(primary).toHaveBeenCalledTimes(2)
  expect(wide).toHaveBeenCalledWith(frame, 300)
  expect(find(frame, 1200)).toBe(face)
  expect(primary).toHaveBeenLastCalledWith(frame, 1200)
  expect(wide).toHaveBeenCalledTimes(2)
  expect(loadWide).toHaveBeenCalledOnce()
})

test('should limit wide scans when the frame contains no face', async () => {
  const primary = vi.fn().mockReturnValue(null)
  const wide = vi.fn().mockReturnValue(null)
  const prepared = Promise.resolve(wide)
  const find = createWideFaceDetection(primary, () => prepared)
  expect(find(frame, 100)).toBeNull()
  await prepared
  expect(find(frame, 200)).toBeNull()
  expect(find(frame, 300)).toBeNull()
  expect(wide).toHaveBeenCalledOnce()
  expect(find(frame, 500)).toBeNull()
  expect(wide).toHaveBeenCalledTimes(2)
})
