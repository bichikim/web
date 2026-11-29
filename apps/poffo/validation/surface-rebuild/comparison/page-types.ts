import type {PlayerBufferingInfo} from '@winter-love/puppet/player'
import type {Entry} from './sdk'
import type {ComparisonController} from './types'

/** Diagnostic page surface consumed by capture tools and browser checks. */
export interface ComparisonPage extends ComparisonController {
  readonly entries: readonly Entry[]
  buffering(): ReadonlyArray<PlayerBufferingInfo>
}

declare global {
  var rebuild: ComparisonPage
  var rebuildReady: boolean | undefined
  var rebuildError: string | undefined
}
