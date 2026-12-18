import {createEffect, createSignal, onCleanup, Show} from 'solid-js'

interface SVoiceSampleProps {
  readonly src: string
  readonly speed: number
  readonly volume: number
  readonly disabled: boolean
}

const FULL_VOLUME = 100

export const SVoiceSample = (props: SVoiceSampleProps) => {
  let audio!: HTMLAudioElement
  const [active, setActive] = createSignal(false)
  const [failed, setFailed] = createSignal(false)

  createEffect(() => {
    audio.playbackRate = props.speed
    audio.volume = props.volume / FULL_VOLUME
  })

  const stop = () => {
    audio.pause()
    audio.currentTime = 0
    setActive(false)
  }
  onCleanup(() => audio.pause())

  const toggle = async () => {
    if (active()) {
      stop()
      return
    }
    setFailed(false)
    setActive(true)
    try {
      await audio.play()
    } catch (cause) {
      if (!(cause instanceof DOMException && cause.name === 'AbortError')) {
        setFailed(true)
        setActive(false)
      }
    }
  }

  return (
    <div class="flex flex-wrap items-center justify-end gap-2">
      <audio
        ref={(element) => (audio = element)}
        src={props.src}
        preload="none"
        onEnded={() => setActive(false)}
        onError={() => {
          setFailed(true)
          setActive(false)
        }}
      />
      <Show when={failed()}>
        <span role="alert" class="text-xs text-ui-danger">
          미리듣기를 재생하지 못했어요.
        </span>
      </Show>
      <button
        type="button"
        class="companion-ui-file-button"
        disabled={props.disabled}
        onClick={toggle}
      >
        {active() ? '중지' : '미리듣기'}
      </button>
    </div>
  )
}
