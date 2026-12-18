import {invoke, isTauri} from '@tauri-apps/api/core'
import {getCurrentWebview} from '@tauri-apps/api/webview'
import type {FacePosition} from '@winter-love/vision-tracking'
import type {CursorPosition} from '@winter-love/poffo-player/tracking/types'
import type {
  TrackingConnection,
  TrackingInput,
  UseTrackingProps,
} from '@winter-love/poffo-player/tracking/use-tracking'
import {useViewport} from './use-viewport'

const connect = ({camera, cursor, mode, onError}: TrackingConnection) => {
  const subscription = crypto.randomUUID()
  let disposed = false
  let stop: (() => void) | undefined
  const start = async () => {
    const webview = getCurrentWebview()
    const unlisten =
      mode === 'cursor'
        ? await webview.listen<CursorPosition>('poffo-cursor', ({payload}) => cursor(payload))
        : await webview.listen<FacePosition>('poffo-face', ({payload}) => camera(payload))
    if (disposed) {
      unlisten()
      return
    }
    stop = unlisten
    if (mode === 'cursor') {
      await invoke('subscribe_poffo_cursor', {enabled: true, subscription})
      if (disposed) {
        await invoke('subscribe_poffo_cursor', {enabled: false, subscription})
      }
    }
  }
  start().catch((cause: unknown) => {
    if (!disposed) {
      onError(cause)
    }
  })
  return () => {
    disposed = true
    stop?.()
    if (mode === 'cursor') {
      invoke('subscribe_poffo_cursor', {enabled: false, subscription}).catch(onError)
    }
  }
}

export const useDesktopTracking = (
  props: Pick<UseTrackingProps, 'mode' | 'cameraSurface' | 'localFace' | 'onError'>,
): TrackingInput | undefined => {
  const viewport = useViewport(
    () =>
      props.localFace === undefined &&
      props.mode() === 'camera' &&
      props.cameraSurface?.() === undefined,
    (cause) => props.onError(cause),
  )
  return props.localFace === undefined && isTauri() ? {connect, viewport} : undefined
}
