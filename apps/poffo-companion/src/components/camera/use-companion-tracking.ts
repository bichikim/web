import {batch, createMemo, createSignal} from 'solid-js'
import type {FacePosition} from '@winter-love/vision-tracking'
import {trackingProfile} from '@winter-love/poffo-player/tracking/profile'
import type {PoffoTrackingOptions} from '@winter-love/poffo-player/tracking/settings'
import {withTrackingProfile} from '@winter-love/poffo-player/tracking/with-profile'
import type {useWidget} from '../../features/library'
import {
  cameraDirection,
  cameraPoseDirection,
  cameraTrackingOptions,
  usesCamera,
} from '../../features/character-view/camera-tracking'
import {cameraIssue, type CameraIssue, openCameraSettings, supportsCameraSettings} from './recovery'

export const useCompanionTracking = (widget: ReturnType<typeof useWidget>) => {
  const {settings} = widget
  const [calibration, setCalibration] = createSignal<PoffoTrackingOptions>()
  const [cameraError, setCameraError] = createSignal<CameraIssue | null>(null)
  const [cameraRevision, setCameraRevision] = createSignal(0)
  const calibrating = createMemo(() => calibration() !== undefined)
  const mode = createMemo(() => settings().tracking)
  const profile = createMemo(() => trackingProfile(settings()))
  const bindings = createMemo(() => profile().bindings)
  const savedOptions = createMemo(() => profile().options)
  const options = createMemo(() => {
    const saved = savedOptions()
    return mode() === 'camera' ? cameraTrackingOptions(saved) : saved
  })
  const [face, setFace] = createSignal<FacePosition | null>(null)
  const direction = () => {
    const point = face()
    const live = calibration() ?? savedOptions()
    switch (mode()) {
      case 'camera':
        return cameraDirection(point, live)
      case 'camera-pose':
        return cameraPoseDirection(point, live)
      default:
        return point
    }
  }
  const clearError = () => setCameraError(null)
  const retryCamera = () => setCameraRevision((revision) => revision + 1)
  const recoverCamera = () => {
    if (cameraError()?.requiresPermission === true && supportsCameraSettings()) {
      return openCameraSettings().catch(() => {
        setCameraError({
          action: '다시 연결',
          message: '기기 설정에서 포포의 카메라 권한을 확인해 주세요.',
          requiresPermission: false,
        })
      })
    }
    retryCamera()
  }
  const toggleCamera = () => {
    clearError()
    widget.toggleCameraTracking()
  }
  const startCalibration = () => {
    if (usesCamera(mode())) {
      if (cameraError() !== null) {
        retryCamera()
      }
      setCalibration(savedOptions() ?? {})
    }
  }
  const cancelCalibration = () => setCalibration(undefined)
  const saveCalibration = () => {
    const draft = calibration()
    const selected = mode()
    if (draft !== undefined && usesCamera(selected) && cameraError() === null) {
      batch(() => {
        widget.configure({
          trackingProfiles: withTrackingProfile(settings(), {options: draft}, selected),
        })
        cancelCalibration()
      })
    }
  }
  const failCamera = (cause: unknown) => setCameraError(cameraIssue(cause))
  return {
    bindings,
    calibrating,
    calibration,
    cameraError,
    cameraRevision,
    cancelCalibration,
    clearError,
    direction,
    face,
    failCamera,
    mode,
    options,
    recoverCamera,
    saveCalibration,
    setCalibration,
    setFace,
    startCalibration,
    toggleCamera,
  }
}
