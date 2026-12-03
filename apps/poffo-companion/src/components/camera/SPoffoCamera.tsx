import {type Accessor, createEffect, createSignal, onCleanup, untrack} from 'solid-js'
import {createCameraSession, type FacePosition} from '@winter-love/vision-tracking'

interface SPoffoCameraProps {
  readonly pose?: Accessor<boolean>
  readonly enabled: Accessor<boolean>
  readonly onPoint: (value: FacePosition) => void
  readonly onError: (cause: unknown) => void
}
export const SPoffoCamera = (props: SPoffoCameraProps) => {
  const [video, setVideo] = createSignal<HTMLVideoElement | null>(null)
  let update: (() => void) | null = null
  const handleTime = () => update?.()
  createEffect(() => {
    const element = video()
    if (!props.enabled() || element === null) {
      return
    }

    try {
      const {stop, update: sample} = createCameraSession({
        onError: (cause) => props.onError(cause),
        onPoint: (point) => untrack(() => props.onPoint(point)),
        pose: props.pose?.() ?? false,
        video: element,
      })
      update = sample
      onCleanup(() => {
        update = null
        stop()
      })
    } catch (cause) {
      props.onError(cause)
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
