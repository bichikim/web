import type {EventSetup} from './brief/types'
import {type Accessor, createEffect, createSignal, onCleanup} from 'solid-js'
import {requestStory} from './request-story'
import type {EventStory} from './story-contract'
import type {EventDraft} from './types'
import type {ModelSelection} from './model-contract'
import {DEFAULT_PLAYER, type PlayerContext} from '../../game/events/player-context'
interface ReadyStory {
  readonly kind: 'complete'
  readonly story: EventStory
}
interface EmptyStory {
  readonly kind: 'idle' | 'loading' | 'error'
}
type StoryState = ReadyStory | EmptyStory
export const useEventStory = (
  draft: Accessor<EventDraft | EventSetup>,
  selection: Accessor<ModelSelection | null>,
  player: Accessor<PlayerContext | null> = () => DEFAULT_PLAYER,
) => {
  const [state, setState] = createSignal<StoryState>({kind: 'idle'})
  let active: AbortController | null = null
  const cancel = () => {
    active?.abort()
    active = null
    setState({kind: 'idle'})
  }
  createEffect(() => [draft(), selection()] as const, cancel)
  onCleanup(cancel)
  const generate = async () => {
    const selected = selection()
    const current = player()
    if (active !== null || selected === null || current === null) {
      return
    }
    const controller = new AbortController()
    active = controller
    setState({kind: 'loading'})
    const result = await requestStory(draft(), controller.signal, selected, current)
    if (active !== controller) {
      return
    }
    active = null
    setState(
      result.ok
        ? {kind: 'complete', story: result.story}
        : {kind: result.code === 'cancelled' ? 'idle' : 'error'},
    )
  }
  return {cancel, generate, state}
}
