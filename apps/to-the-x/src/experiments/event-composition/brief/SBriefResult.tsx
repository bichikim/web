import {createMemo, For, Show} from 'solid-js'
import {SEventStory} from '../SEventStory'
import {SNarrationInput} from '../SNarrationInput'
import {ISSUE_NAMES} from '../presentation'
import {ACTION_CHOICE_IDS} from '../story-contract'
import type {PlaybackSnapshot} from '../playback-types'
import type {StoryModels} from '../use-story-models'
import type {PlayerContext} from '../../../game/events/player-context'
import type {BriefResult, EventSetup, OutcomeEdit, ValidBrief} from './types'
import {SOutcomeEditor} from './SOutcomeEditor'

export interface SBriefResultProps {
  readonly draft: EventSetup
  readonly composition: ValidBrief
  readonly result: BriefResult
  readonly models: StoryModels
  readonly onSnapshot: (snapshot: PlaybackSnapshot | null) => void
  readonly player: PlayerContext | null
  readonly onEdit: (edit: OutcomeEdit) => void
}
export const SBriefResult = (props: SBriefResultProps) => {
  const playerInput = createMemo(() => (props.result.ok ? props.player : null))
  const ready = () => (props.result.ok ? props.result : null)
  const kinds = () =>
    props.composition.event.outcomes.flatMap((outcome) =>
      outcome.kind === 'closed' ? [] : [outcome.kind],
    )
  return (
    <section class="min-w-0 space-y-5" aria-label="조합 결과">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <h2 class="m-0 text-xl font-medium">{props.composition.event.locationName}</h2>
        <output class="text-sm text-muted" aria-label="예상 소요 턴">
          예상 소요 턴 {props.composition.event.estimatedTurns}
        </output>
      </div>
      <For each={ACTION_CHOICE_IDS.slice(0, props.draft.choiceCount - 1)}>
        {(id, index) => (
          <section
            class="space-y-4 border-t border-line pt-4"
            aria-label={`선택 ${String.fromCharCode('A'.charCodeAt(0) + index())}`}
          >
            <h3 class="m-0 text-sm font-medium">
              선택 {String.fromCharCode('A'.charCodeAt(0) + index())}
            </h3>
            <For each={kinds()}>
              {(kind) => (
                <SOutcomeEditor
                  choiceId={id}
                  kind={kind}
                  plan={
                    props.composition.narration.outcomes.find(
                      (plan) => plan.choiceId === id && plan.kind === kind,
                    )!
                  }
                  context={props.composition.context}
                  draft={props.draft}
                  onChange={props.onEdit}
                />
              )}
            </For>
          </section>
        )}
      </For>
      <Show when={!props.result.ok}>
        <p class="m-0 text-sm text-error" role="alert">
          {ISSUE_NAMES.input}
        </p>
      </Show>
      <SEventStory
        draft={props.draft}
        event={props.composition.event}
        models={props.models}
        onSnapshot={props.onSnapshot}
        player={playerInput()}
      />
      <Show when={ready()}>{(current) => <SNarrationInput input={current().narration} />}</Show>
    </section>
  )
}
