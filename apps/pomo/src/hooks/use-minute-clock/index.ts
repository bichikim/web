import {type Accessor, createEffect, createMemo, createSignal, onCleanup} from 'solid-js'
import {visibilityInterval} from 'src/utils/visibility-interval'

const MINUTE_MILLISECONDS = 60_000
const subscribers = new Set<(now: number) => void>()
let stopClock: (() => void) | undefined

const subscribe = (callback: (now: number) => void) => {
  subscribers.add(callback)
  callback(Date.now())
  stopClock ??= visibilityInterval({
    callback: () => {
      const now = Date.now()
      subscribers.forEach((update) => update(now))
    },
    interval: MINUTE_MILLISECONDS,
    runOnVisible: true,
  })
  return () => {
    subscribers.delete(callback)
    if (subscribers.size === 0) {
      stopClock?.()
      stopClock = undefined
    }
  }
}

/** Shares a minute clock among enabled consumers while the page is visible. */
export const useMinuteClock = (enabled: Accessor<boolean>): Accessor<number> => {
  const [now, setNow] = createSignal(Date.now())
  const active = createMemo(enabled)
  createEffect(() => {
    if (active()) {
      onCleanup(subscribe(setNow))
    }
  })
  return now
}
