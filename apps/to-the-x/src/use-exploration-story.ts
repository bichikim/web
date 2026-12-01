import {createEffect, createMemo, createSignal, onCleanup, untrack} from 'solid-js'
import type {EventStory} from './game/events/story-contract'
import {requestExplorationStory} from './request-exploration-story'
import type {GameController} from './use-game'

interface PreparedStory {
  readonly event: string
  readonly key: string
  readonly story: EventStory
}

export const useExplorationStory = (game: GameController) => {
  const [loading, setLoading] = createSignal(false)
  const [failed, setFailed] = createSignal(false)
  const [queued, setQueued] = createSignal<PreparedStory>()
  let active: AbortController | undefined
  let retained: PreparedStory | undefined
  const pending = () => {
    const current = game.state()
    return current?.phase === 'lost'
      ? undefined
      : current?.explorations?.find((event) => event.state.kind === 'pending')
  }
  const key = createMemo(() => {
    const event = pending()
    return event === undefined ? '' : `${game.revision()}:${event.id}`
  })
  const release = (controller: AbortController, succeeded: boolean) => {
    if (active === controller) {
      active = undefined
      setLoading(false)
      setFailed(!succeeded)
    }
  }
  const generate = async () => {
    const event = untrack(pending)
    if (event === undefined || active !== undefined) {
      return
    }
    const eventKey = untrack(key)
    const controller = new AbortController()
    active = controller
    setLoading(true)
    setFailed(false)
    if (retained?.key === eventKey) {
      setQueued(retained)
      return
    }
    try {
      const result = await requestExplorationStory(event, controller.signal)
      if (active !== controller || key() !== eventKey) {
        return
      }
      if (result.ok) {
        retained = {event: event.id, key: eventKey, story: result.story}
        setQueued(retained)
      } else {
        release(controller, false)
      }
    } catch {
      release(controller, false)
    }
  }
  const submit = async (prepared: PreparedStory) => {
    const controller = active
    if (controller === undefined || untrack(key) !== prepared.key) {
      return
    }
    setQueued(undefined)
    const accepted = await untrack(() => game.acceptStory(prepared.event, prepared.story))
    release(controller, accepted)
  }
  createEffect(key, (eventKey) => {
    active?.abort()
    active = undefined
    retained = undefined
    setQueued(undefined)
    setLoading(false)
    setFailed(false)
    if (eventKey !== '') {
      generate()
    }
  })
  createEffect(
    () => {
      const prepared = queued()
      return prepared?.key === key() && !game.busy() ? prepared : undefined
    },
    (prepared) => {
      if (prepared !== undefined) {
        submit(prepared)
      }
    },
  )
  onCleanup(() => {
    active?.abort()
    active = undefined
  })
  return {failed, generate, loading}
}
