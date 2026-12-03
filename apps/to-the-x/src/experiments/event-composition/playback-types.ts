import type {ComposedEvent, OutcomeKind} from './types'
import type {EventChoice, EventStory} from './story-contract'
import type {EffectChange, EffectContext} from '../../game/events/effect-contract'
import type {DecisionInput} from '../../game/events/player-context'
import type {ResearchAdjustment} from '../../game/events/research-chances'

export interface PlaybackEvent extends Pick<
  ComposedEvent,
  'seed' | 'locationName' | 'task' | 'work' | 'estimatedTurns' | 'outcomes' | 'research'
> {}

export interface PlaybackProgress {
  readonly amount: number
  readonly turns: number
}
export interface PlaybackChoice {
  readonly kind: 'choice'
}
export interface PlaybackIgnored {
  readonly kind: 'ignored'
}
export interface PlaybackError {
  readonly kind: 'error'
}
export interface PlaybackWork extends PlaybackProgress {
  readonly kind: 'working' | 'ready' | 'expired'
}
export interface PlaybackFinished extends PlaybackProgress {
  readonly kind: 'finished'
  readonly outcome: Exclude<OutcomeKind, 'closed'>
}
export type PlaybackState =
  | PlaybackChoice
  | PlaybackIgnored
  | PlaybackWork
  | PlaybackFinished
  | PlaybackError
export interface PlaybackSnapshot {
  readonly choiceId?: EventChoice['id'] | null
  readonly decision?: DecisionInput | null
  readonly research?: ResearchAdjustment
  readonly story: EventStory
  readonly state: PlaybackState
  readonly context: EffectContext
  readonly changes: readonly EffectChange[]
}
export interface PlaybackDraw {
  readonly kind: 'draw'
  readonly value: number
}
export interface PlaybackCommand {
  readonly kind: 'resolve' | 'ignore' | 'turn'
}
export type PlaybackAction = PlaybackDraw | PlaybackCommand
