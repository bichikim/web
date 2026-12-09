import {For, Show} from 'solid-js'
import type {EventDraft, ValidComposition} from './types'
import {OUTCOME_NAMES, outcomeCondition} from './presentation'
import {SNarrationInput} from './SNarrationInput'
import {SEventStory} from './SEventStory'
import type {StoryModels} from './use-story-models'
import type {PlaybackSnapshot} from './playback-types'
import type {PlayerContext} from '../../game/events/player-context'
export interface SEventResultProps {
  readonly draft: EventDraft
  readonly composition: ValidComposition
  readonly models: StoryModels
  readonly onSnapshot?: (snapshot: PlaybackSnapshot | null) => void
  readonly player?: PlayerContext | null
}
export const SEventResult = (props: SEventResultProps) => (
  <section class="min-w-0 space-y-5" aria-label="조합 결과">
    <div>
      <h2 class="m-0 text-xl font-medium">{props.composition.event.preset.name}</h2>
      <p class="mb-0 mt-2 text-sm leading-relaxed text-muted">
        {props.composition.narration.location} · {props.composition.event.trigger.name}
        <Show when={props.composition.event.actor}>{(actor) => <> · {actor()}</>}</Show>
      </p>
      <p class="mb-0 mt-4 text-sm leading-relaxed">{props.composition.event.preset.hiddenFact}</p>
    </div>
    <div class="flex flex-wrap items-center justify-between gap-4 border-y border-line py-4">
      <div class="space-y-1">
        <h3 class="m-0 text-sm font-medium">{props.composition.event.task.name}</h3>
        <p class="m-0 text-xs text-muted">
          {props.composition.event.task.requirements.join(' · ')}
        </p>
      </div>
      <output class="text-right text-sm text-muted" aria-label="예상 소요 턴">
        예상 소요 턴{' '}
        <span class="s-stat ml-2 text-lg text-signal">
          {props.composition.event.estimatedTurns}
        </span>
      </output>
    </div>
    <For each={props.composition.event.outcomes}>
      {(outcome) => (
        <div class="border-l-2 border-line pl-4">
          <h3 class="mb-3 mt-0 text-sm font-medium">
            {OUTCOME_NAMES[outcome.kind]}
            {outcome.chance === null ? '' : ` ${outcome.chance}%`}
          </h3>
          <dl class="m-0 grid gap-2 text-sm leading-relaxed">
            <div>
              <dt class="text-xs text-muted">판정 조건</dt>
              <dd class="m-0 mt-1">{outcomeCondition(props.composition.event, outcome)}</dd>
            </div>
          </dl>
        </div>
      )}
    </For>
    <SEventStory
      draft={props.draft}
      event={props.composition.event}
      models={props.models}
      onSnapshot={props.onSnapshot}
      player={props.player}
    />
    <SNarrationInput input={props.composition.narration} />
  </section>
)
