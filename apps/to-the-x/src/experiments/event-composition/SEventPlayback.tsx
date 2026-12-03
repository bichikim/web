import {createEffect, For, onCleanup, Show, untrack} from 'solid-js'
import type {EventStory} from './story-contract'
import {useEventPlayback} from './use-event-playback'
import {SOutcomeStory} from './SOutcomeStory'
import type {PlaybackEvent, PlaybackSnapshot} from './playback-types'

export interface SEventPlaybackProps {
  readonly event: PlaybackEvent
  readonly story: EventStory
  readonly onSnapshot?: (snapshot: PlaybackSnapshot | null) => void
  readonly disabled?: boolean
}
export const SEventPlayback = (props: SEventPlaybackProps) => {
  const playback = useEventPlayback(
    () => props.event,
    () => props.story,
  )
  createEffect(
    () => ({
      changes: playback.changes(),
      choiceId: playback.choiceId(),
      context: playback.context(),
      decision: playback.decision(),
      research: playback.research(),
      state: playback.state(),
      story: props.story,
    }),
    (snapshot) => {
      untrack(() => props.onSnapshot?.(snapshot))
    },
  )
  onCleanup(() => untrack(() => props.onSnapshot?.(null)))
  return (
    <section class="space-y-4" aria-label="이벤트 이야기" aria-live="polite">
      <h3 class="m-0 text-xs font-normal text-muted">이벤트 이야기</h3>
      <h4 class="m-0 text-lg font-medium">{props.story.title}</h4>
      <p class="m-0 whitespace-pre-wrap break-words text-sm leading-loose">{props.story.story}</p>
      <div class="flex flex-col items-stretch gap-2">
        <For each={props.story.choices}>
          {(choice) => (
            <button
              class="s-button whitespace-normal text-left"
              type="button"
              aria-pressed={playback.choiceId() === choice.id ? 'true' : 'false'}
              disabled={props.disabled || playback.state().kind !== 'choice'}
              onClick={() => playback.choose(choice.id)}
            >
              {choice.text}
            </button>
          )}
        </For>
      </div>
      <Show when={playback.progress()}>
        {(progress) => (
          <output class="block text-sm text-muted" aria-label="작업량">
            작업량 {progress().amount} / {props.event.work.amount} · {progress().turns} /{' '}
            {props.event.estimatedTurns}턴
          </output>
        )}
      </Show>
      <Show when={playback.state().kind === 'working'}>
        <button class="s-action" type="button" disabled={props.disabled} onClick={playback.advance}>
          턴 진행
        </button>
      </Show>
      <Show when={playback.state().kind === 'ignored' || playback.state().kind === 'expired'}>
        <p class="m-0 text-sm text-muted">종료</p>
      </Show>
      <Show when={playback.outcome()}>{(outcome) => <SOutcomeStory outcome={outcome()} />}</Show>
      <Show when={playback.state().kind === 'error'}>
        <p class="m-0 text-sm text-error" role="alert">
          생성 실패
        </p>
      </Show>
    </section>
  )
}
