import type {EventSetup} from './brief/types'
import {Show} from 'solid-js'
import {useEventStory} from './use-event-story'
import type {EventDraft} from './types'
import type {StoryModels} from './use-story-models'
import {SStoryModels} from './SStoryModels'
import {SEventPlayback} from './SEventPlayback'
import type {PlaybackEvent, PlaybackSnapshot} from './playback-types'
import {DEFAULT_PLAYER, type PlayerContext} from '../../game/events/player-context'
export interface SEventStoryProps {
  readonly draft: EventDraft | EventSetup
  readonly event: PlaybackEvent
  readonly models: StoryModels
  readonly onSnapshot?: (snapshot: PlaybackSnapshot | null) => void
  readonly player?: PlayerContext | null
}
export const SEventStory = (props: SEventStoryProps) => {
  const story = useEventStory(
    () => props.draft,
    () => props.models.selection(),
    () => (props.player === undefined ? DEFAULT_PLAYER : props.player),
  )
  const loading = () => story.state().kind === 'loading'
  const generated = () => {
    const current = story.state()
    return current.kind === 'complete' ? current.story : null
  }
  return (
    <div class="space-y-4 border-t border-line pt-5">
      <SStoryModels models={props.models} />
      <div class="flex items-center gap-2">
        <button
          class="s-action"
          type="button"
          disabled={loading() || props.models.selection() === null || props.player === null}
          onClick={story.generate}
        >
          {loading() ? '생성 중' : '이야기 생성'}
        </button>
        <Show when={loading()}>
          <button class="s-button" type="button" onClick={story.cancel}>
            취소
          </button>
        </Show>
      </div>
      <Show when={story.state().kind === 'error' || props.models.failed()}>
        <p class="m-0 text-sm text-error" role="alert">
          생성 실패
        </p>
      </Show>
      <Show when={generated()} keyed>
        {(current) => (
          <SEventPlayback
            event={props.event}
            story={current}
            onSnapshot={props.onSnapshot}
            disabled={props.player === null}
          />
        )}
      </Show>
    </div>
  )
}
