import {expect, test} from 'vitest'
import {createTrackingParameters} from '@winter-love/poffo-player/tracking/parameters'
import {
  cameraCalibrationCenter,
  cameraDirection,
  cameraPoseDirection,
  cameraTrackingOptions,
} from '../camera-tracking'

const head = [{defaultValue: 0, id: 'ParamAngleX', maximum: 30, minimum: -30}]

test('should treat the calibrated face position as neutral and return there on face loss', () => {
  const options = {centerX: 0.4, centerY: -0.5}
  const position = {detected: true, x: 0.4, y: -0.5}
  const missing = {detected: false, x: 0, y: 0}
  expect(cameraDirection(position, options)).toEqual({detected: true, x: 0, y: 0})
  expect(cameraDirection(missing, options)).toBe(missing)
})

test('should retain the center response and turn farther for faces nearer the camera edge', () => {
  const map = createTrackingParameters(head, {}, cameraTrackingOptions())
  const angle = (x: number) => map(cameraDirection({detected: true, x, y: 0})!).ParamAngleX
  expect(angle(0.5)).toBeCloseTo(6)
  expect(angle(1)).toBeCloseTo(12)
  expect(angle(1.4)).toBeCloseTo(16.8)
})

test('should calibrate horizontal and vertical movement independently from the neutral position', () => {
  const options = {cameraDirectionX: -1 as const, cameraGainX: 2, cameraGainY: 0.5, centerY: -0.2}
  const parameters = [...head, {defaultValue: 0, id: 'ParamAngleY', maximum: 30, minimum: -30}]
  const map = createTrackingParameters(parameters, {}, cameraTrackingOptions(options))
  const direction = cameraDirection({detected: true, x: 0.4, y: 0.1}, options)!
  const values = map(direction)
  expect(values.ParamAngleX).toBeCloseTo(-9.6)
  expect(values.ParamAngleY).toBeCloseTo(3)
  const neutral = map(cameraDirection({detected: true, x: 0, y: -0.2}, options)!)
  expect(neutral).toEqual({ParamAngleX: 0, ParamAngleY: 0})
})

test('should calibrate the head and eyes from measured pose and leave body tracking independent', () => {
  const origin = {
    detected: true,
    pose: {eyes: {x: 0.15, y: 0}, head: {x: 0.4, y: 0.3, z: 0.1}},
    x: 0.2,
    y: 0.4,
  }
  const centers = cameraCalibrationCenter('camera-pose', origin)
  expect(cameraCalibrationCenter('camera-pose', {...origin, pose: null})).toBeNull()
  expect(cameraCalibrationCenter('camera', origin)).toEqual({centerX: 0.2, centerY: 0.4})
  expect(cameraPoseDirection(origin, centers ?? {})?.pose).toEqual({
    eyes: {x: 0, y: 0},
    head: {x: 0, y: 0, z: 0},
  })
  const body = {x: 0.6, y: 0}
  const motion = {...origin, body, pose: {eyes: {x: 0.2, y: -0.4}, head: {x: 0.6, y: 0.7, z: 0.2}}}
  const adjusted = cameraPoseDirection(motion, {
    ...centers,
    cameraDirectionX: -1,
    cameraGainX: 2,
    cameraGainY: 0.5,
  })
  expect(adjusted?.pose?.head).toEqual({
    x: expect.closeTo(-0.4),
    y: expect.closeTo(0.2),
    z: expect.closeTo(0.1),
  })
  expect(adjusted?.pose?.eyes).toEqual({x: expect.closeTo(-0.1), y: expect.closeTo(-0.2)})
  expect(adjusted?.body).toBe(body)
})
