import {OUTCOME_NAMES} from './presentation'
import type {OutcomeStory} from './story-contract'

export interface SOutcomeStoryProps {
  readonly outcome: OutcomeStory
}
export const SOutcomeStory = (props: SOutcomeStoryProps) => (
  <section
    class="space-y-3 border-t border-line pt-5"
    aria-label={OUTCOME_NAMES[props.outcome.kind]}
  >
    <h4 class="m-0 text-sm text-signal">{OUTCOME_NAMES[props.outcome.kind]}</h4>
    <h5 class="m-0 text-base font-medium">{props.outcome.title}</h5>
    <p class="m-0 whitespace-pre-wrap break-words text-sm leading-loose">{props.outcome.story}</p>
  </section>
)
