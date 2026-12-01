import type {SemanticBinding} from '@winter-love/wallpaper/settings/semantics'
import type {Accessor} from 'solid-js'
import type {AgentStateBindings} from '@winter-love/wallpaper/settings/agent-state'

export type {
  PoffoDisplayOptions,
  PoffoLipSyncControls,
  PoffoMotionControls,
  PoffoTouchControls,
} from '@winter-love/poffo-player'

export interface PoffoAgentControls {
  readonly semanticBindings?: Accessor<readonly SemanticBinding[] | undefined>
  readonly agentBindings?: Accessor<AgentStateBindings | undefined>
}
