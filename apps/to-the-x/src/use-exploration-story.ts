import {createEffect, createMemo, createSignal, onCleanup} from 'solid-js'
import {requestExplorationStory} from './request-exploration-story'
import type {GameController} from './use-game'
export const useExplorationStory = (game: GameController) => {
  const [loading, setLoading] = createSignal(false)
  const [failed, setFailed] = createSignal(false)
  let active: AbortController | null = null
  const pending = () => {
    const current = game.state()
    return current?.phase === 'lost'
      ? undefined
      : current?.explorations?.find((event) => event.state.kind === 'pending')
  }
  const key = createMemo(() =>
    pending() === undefined ? '' : `${game.revision()}:${pending()!.id}`,
  )
  const generate = async () => {
    const event = pending()
    if (event === undefined || active !== null) {
      return
    }
    const controller = new AbortController()
    active = controller
    setLoading(true)
    setFailed(false)
    try {
      const result = await requestExplorationStory(event, controller.signal)
      if (controller.signal.aborted || active !== controller) {
        return
      }
      if (!result.ok) {
        setFailed(true)
      } else if (!(await game.acceptStory(event.id, result.story))) {
        setFailed(true)
      }
    } catch {
      if (!controller.signal.aborted && active === controller) {
        setFailed(true)
      }
    } finally {
      if (active === controller) {
        active = null
        setLoading(false)
      }
    }
  }
  createEffect(key, () => {
    active?.abort()
    active = null
    setLoading(false)
    setFailed(false)
    if (key() !== '') {
      generate()
    }
  })
  onCleanup(() => active?.abort())
  return {failed, generate, loading}
}
