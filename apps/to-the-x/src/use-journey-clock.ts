import {type Accessor, createEffect, createMemo, createSignal} from 'solid-js'
import {journeyCalendarReading, type JourneyClock, journeyMonthMinute} from './game/journey-time'

export const useJourneyClock = (
  clock: Accessor<JourneyClock | undefined>,
  finished: Accessor<boolean>,
) => {
  const [minute, setMinute] = createSignal(0)
  const reading = createMemo(() => journeyCalendarReading(minute()))
  createEffect(
    () => [clock(), finished()] as const,
    ([current, ended]) => {
      if (current === undefined) {
        setMinute(0)
        return
      }
      const running = !ended && !current.paused
      let frame: number | undefined
      const update = () => {
        const wallTime = ended ? (current.receivedAt ?? current.serverNow) : Date.now()
        setMinute(journeyMonthMinute(current, wallTime))
        if (running) {
          frame = requestAnimationFrame(update)
        }
      }
      update()
      return () => {
        if (frame !== undefined) {
          cancelAnimationFrame(frame)
        }
      }
    },
  )
  return {
    day: createMemo(() => reading().day),
    time: () => reading().time,
  }
}
