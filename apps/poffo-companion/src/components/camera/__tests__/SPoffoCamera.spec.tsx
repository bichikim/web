/** @vitest-environment jsdom */
import {cleanup, render} from '@solidjs/testing-library'
import {createSignal} from 'solid-js'
import {createCameraSession} from '@winter-love/vision-tracking'
import {afterEach, expect, test, vi} from 'vitest'
import {SPoffoCamera} from '../SPoffoCamera'

vi.mock('@winter-love/vision-tracking', () => ({createCameraSession: vi.fn()}))

const openCamera = vi.mocked(createCameraSession)
const mountCamera = (enabled = true) => {
  const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
  const stop = vi.fn()
  openCamera.mockReturnValue({stop, update: vi.fn()})
  const [revision, setRevision] = createSignal(0)
  const onError = vi.fn()
  render(() => (
    <SPoffoCamera
      enabled={() => enabled}
      onError={onError}
      onPoint={vi.fn()}
      pose={() => true}
      revision={revision}
    />
  ))
  const setVisibility = (state: DocumentVisibilityState) => {
    visibility.mockReturnValue(state)
    document.dispatchEvent(new Event('visibilitychange'))
  }
  return {onError, retry: () => setRevision((value) => value + 1), setVisibility, stop}
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  vi.restoreAllMocks()
  delete document.documentElement.dataset.androidForeground
})

test('should release the camera while hidden and reopen the same mode when visible', () => {
  const {setVisibility, stop} = mountCamera()
  expect(openCamera).toHaveBeenCalledTimes(1)
  setVisibility('hidden')
  expect(stop).toHaveBeenCalledTimes(1)
  expect(openCamera).toHaveBeenCalledTimes(1)
  setVisibility('visible')
  expect(openCamera).toHaveBeenCalledTimes(2)
  expect(openCamera).toHaveBeenLastCalledWith(expect.objectContaining({pose: true}))
})

test('should ignore a late camera error after the app is hidden', () => {
  const {onError, setVisibility} = mountCamera()
  const opening = openCamera.mock.calls[0]?.[0]
  setVisibility('hidden')
  opening?.onError(new Error('Camera disconnected'))
  expect(onError).not.toHaveBeenCalled()
})

test('should keep a disabled camera off when returning to the app', () => {
  const {setVisibility} = mountCamera(false)
  setVisibility('hidden')
  setVisibility('visible')
  expect(openCamera).not.toHaveBeenCalled()
})

test('should wait for Android to return to the foreground even if the WebView reports visible', () => {
  const {setVisibility, stop} = mountCamera()
  document.documentElement.dataset.androidForeground = 'false'
  globalThis.dispatchEvent(new Event('poffo-foreground'))
  expect(stop).toHaveBeenCalledTimes(1)
  setVisibility('hidden')
  setVisibility('visible')
  expect(openCamera).toHaveBeenCalledTimes(1)

  document.documentElement.dataset.androidForeground = 'true'
  globalThis.dispatchEvent(new Event('poffo-foreground'))
  expect(openCamera).toHaveBeenCalledTimes(2)
})

test('should open a fresh camera session when retrying in the foreground', () => {
  const {onError, retry, stop} = mountCamera()
  openCamera.mock.calls[0]?.[0].onError(new Error('Camera disconnected'))
  expect(onError).toHaveBeenCalledTimes(1)
  expect(openCamera).toHaveBeenCalledTimes(1)
  retry()
  expect(stop).toHaveBeenCalledTimes(1)
  expect(openCamera).toHaveBeenCalledTimes(2)
})
