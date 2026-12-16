import {invoke, isTauri} from '@tauri-apps/api/core'

export interface CameraIssue {
  readonly action: string
  readonly message: string
  readonly requiresPermission: boolean
}

export const supportsCameraSettings = () => isTauri() && navigator.userAgent.includes('Android')

export const cameraIssue = (cause: unknown): CameraIssue => {
  const requiresPermission = cause instanceof DOMException && cause.name === 'NotAllowedError'
  return {
    action: requiresPermission && supportsCameraSettings() ? '카메라 권한 열기' : '다시 연결',
    message: requiresPermission
      ? '카메라 권한을 허용해 주세요.'
      : '시선 카메라가 연결되지 않았어요.',
    requiresPermission,
  }
}

export const openCameraSettings = () => invoke<void>('companion_open_camera_settings')
