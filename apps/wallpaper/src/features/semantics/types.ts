import type {MotionPlayback, MotionPlaybackOptions, Player} from '@winter-love/puppet/player'
import type {SemanticAction} from '@winter-love/wallpaper/settings/semantics'

export interface CharacterAction {
  readonly action: SemanticAction
  readonly label: string
  /** Authored playback settings for an action layered over a base motion. */
  readonly motionOptions?: MotionPlaybackOptions
  /** Channels affected by this behavior, used for ownership and motion-history release; omitted when unknown. */
  readonly parameterIds?: readonly string[]
}

export interface SemanticSelection {
  readonly group: string
  readonly action: CharacterAction
}
export interface SemanticPlayer {
  readonly setExpressionLayer: Player['setExpressionLayer']
  readonly resetMotionHistory: Player['resetMotionHistory']
  readonly startMotion: (
    id: string,
    options: MotionPlaybackOptions,
  ) => (Pick<MotionPlayback, 'stop'> & Partial<Pick<MotionPlayback, 'fadeOut'>>) | undefined
}

export interface ContextAction {
  readonly id: string
  readonly label: string
  readonly checked: boolean
}
