import {resolveTrackingResponse} from '@winter-love/poffo-player/tracking/response'
import {
  DEFAULT_TRACKING_OPTIONS,
  type PoffoTracking,
  type PoffoTrackingOptions,
  TRACKING_LIMITS,
} from '@winter-love/poffo-player/tracking/settings'
import {CAMERA_POSITION_LIMIT, type FacePosition} from '@winter-love/vision-tracking'

export type CameraTrackingMode = 'camera' | 'camera-pose'

export const usesCamera = (mode?: PoffoTracking): mode is CameraTrackingMode =>
  mode === 'camera' || mode === 'camera-pose'

// A fixed range keeps the follower running while the neutral point or gain is being adjusted.
const CAMERA_FRAME_RANGE = 2 * CAMERA_POSITION_LIMIT
const RANGE_X = CAMERA_FRAME_RANGE * TRACKING_LIMITS.cameraGainX.max
const RANGE_Y = CAMERA_FRAME_RANGE * TRACKING_LIMITS.cameraGainY.max

const cameraAxisGain = (options: PoffoTrackingOptions) => ({
  x:
    (options.cameraGainX ?? DEFAULT_TRACKING_OPTIONS.cameraGainX) * (options.cameraDirectionX ?? 1),
  y:
    (options.cameraGainY ?? DEFAULT_TRACKING_OPTIONS.cameraGainY) * (options.cameraDirectionY ?? 1),
})

export const cameraCalibrationCenter = (
  mode: CameraTrackingMode,
  point: FacePosition | null,
): PoffoTrackingOptions | null => {
  if (point?.detected !== true) {
    return null
  }
  if (mode === 'camera') {
    return {centerX: point.x, centerY: point.y}
  }
  const {pose} = point
  if (!pose) {
    return null
  }
  return {
    poseEyeCenterX: pose.eyes.x,
    poseEyeCenterY: pose.eyes.y,
    poseHeadCenterX: pose.head.x,
    poseHeadCenterY: pose.head.y,
    poseHeadCenterZ: pose.head.z ?? 0,
  }
}

export const cameraDirection = (
  point: FacePosition | null,
  options: PoffoTrackingOptions = {},
): FacePosition | null => {
  if (point === null || point.detected === false) {
    return point
  }
  const {centerX = 0, centerY = 0} = options
  const gain = cameraAxisGain(options)
  return {
    ...point,
    x: ((point.x - centerX) * gain.x) / RANGE_X,
    y: ((point.y - centerY) * gain.y) / RANGE_Y,
  }
}

export const cameraPoseDirection = (
  point: FacePosition | null,
  options: PoffoTrackingOptions = {},
): FacePosition | null => {
  if (point === null || point.detected === false || !point.pose) {
    return point
  }
  const {eyes, head} = point.pose
  const gain = cameraAxisGain(options)
  return {
    ...point,
    pose: {
      eyes: {
        x: (eyes.x - (options.poseEyeCenterX ?? 0)) * gain.x,
        y: (eyes.y - (options.poseEyeCenterY ?? 0)) * gain.y,
      },
      head: {
        x: (head.x - (options.poseHeadCenterX ?? 0)) * gain.x,
        y: (head.y - (options.poseHeadCenterY ?? 0)) * gain.y,
        z: (head.z ?? 0) - (options.poseHeadCenterZ ?? 0),
      },
    },
  }
}

export const cameraTrackingOptions = (options: PoffoTrackingOptions = {}): PoffoTrackingOptions => {
  const head = resolveTrackingResponse(options, 'head')
  const eye = resolveTrackingResponse(options, 'eye')
  // Preserve the response to the original camera coordinates after normalization.
  return {
    ...options,
    eyeResponseX: eye.x * RANGE_X,
    eyeResponseY: eye.y * RANGE_Y,
    headResponseX: head.x * RANGE_X,
    headResponseY: head.y * RANGE_Y,
  }
}
