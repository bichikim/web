import {type Accessor, createEffect, createSignal, onCleanup, untrack} from 'solid-js'
import {createCameraSession, type FacePosition} from '@winter-love/vision-tracking'

interface SPoffoCameraProps {
  readonly pose?: Accessor<boolean>
  readonly enabled: Accessor<boolean>
  readonly revision?: Accessor<number>
  readonly onStart?: () => void
  readonly onPoint: (value: FacePosition) => void
  readonly onError: (cause: unknown) => void
}
const isForeground = () => document.documentElement.dataset.androidForeground !== 'false'

export const SPoffoCamera = (props: SPoffoCameraProps) => {
  const [video, setVideo] = createSignal<HTMLVideoElement | null>(null)
  const [visible, setVisible] = createSignal(document.visibilityState === 'visible')
  const [foreground, setForeground] = createSignal(isForeground())
  const handleVisibility = () => setVisible(document.visibilityState === 'visible')
  const handleForeground = () => setForeground(isForeground())
  document.addEventListener('visibilitychange', handleVisibility)
  globalThis.addEventListener('poffo-foreground', handleForeground)
  onCleanup(() => {
    document.removeEventListener('visibilitychange', handleVisibility)
    globalThis.removeEventListener('poffo-foreground', handleForeground)
  })
  let update: (() => void) | null = null
  const handleTime = () => update?.()
  createEffect(() => {
    const element = video()
    if (!foreground() || !visible() || !props.enabled() || element === null) {
      return
    }

    const pose = props.pose?.() ?? false
    props.revision?.()
    let active = true
    const report = (cause: unknown) => {
      if (active && isForeground() && document.visibilityState === 'visible') {
        untrack(() => props.onError(cause))
      }
    }
    untrack(() => props.onStart?.())
    try {
      const {stop, update: sample} = createCameraSession({
        fullPositionRange: true,
        onError: report,
        onPoint: (point) => untrack(() => props.onPoint(point)),
        pose,
        video: element,
        wideFaceDetection: !pose,
      })
      update = sample
      onCleanup(() => {
        active = false
        update = null
        stop()
      })
    } catch (cause) {
      report(cause)
    }
  })
  return (
    <video
      ref={setVideo}
      muted
      playsinline
      onTimeUpdate={handleTime}
      aria-hidden="true"
      class="pointer-events-none fixed h-px w-px opacity-0"
    />
  )
}
