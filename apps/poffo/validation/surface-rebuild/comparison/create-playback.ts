import {settings} from './configuration'
import type {Values, View} from './types'
interface CreatePlaybackOptions {
  /** Current crop determines the animated controls. */
  readonly view: () => View
  /** Applies each input without blocking on a capture. */
  readonly apply: (values: Values) => void
  /** Updates the play/stop control. */
  readonly playing: (running: boolean) => void
  /** Browser-owned animation frame scheduler. */
  readonly schedule: (callback: (now: number) => void) => void
}
export const createPlayback = (options: CreatePlaybackOptions) => {
  const {schedule} = options
  let running = false
  let generation = 0
  function stop() {
    running = false
    generation += 1
    options.playing(false)
  }
  function play() {
    if (running) {
      stop()
      return
    }
    running = true
    generation += 1
    const active = generation
    let origin: number | undefined
    options.playing(true)
    const step = (now: number) => {
      if (!running || active !== generation) {
        return
      }
      origin ??= now
      const phase = (now - origin) / settings.milliseconds
      const wave = Math.sin((phase * Math.PI * 2) / settings.period)
      const next: Values =
        options.view() === 'face'
          ? {
              'face-x': settings.headX * wave,
              'face-y': settings.headY * Math.sin((phase * Math.PI) / settings.period),
              'mouth-offset-x': wave,
              'mouth-open': (Math.sin((phase * Math.PI * 2) / settings.period) + 1) / 2,
              'puffed-cheeks': (wave + 1) / 2,
            }
          : {
              'arm-left-shoulder': settings.armAngle * wave,
              'arm-right-elbow': -settings.armAngle * wave,
              'body-x': settings.bodyX * wave,
              'body-y': settings.bodyY * Math.sin((phase * Math.PI) / settings.period),
              breath: (wave + 1) / 2,
            }
      options.apply(next)
      if (running && active === generation) {
        schedule(step)
      }
    }
    schedule(step)
  }

  return {
    play,
    get running() {
      return running
    },
    stop,
  }
}
