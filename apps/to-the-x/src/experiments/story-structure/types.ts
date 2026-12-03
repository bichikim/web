export type StructureKind = 'rescue' | 'breakdown' | 'signal'
export type ChoiceId = 'A' | 'B'
export type EffectTarget =
  | 'population'
  | 'energy'
  | 'metal'
  | 'consumables'
  | 'research'
  | 'crewExperience'
  | 'shuttle'

export interface StructureEffect {
  readonly target: EffectTarget
  readonly delta: number
}

export interface StructureOutcome {
  readonly result: string
  readonly effects?: readonly StructureEffect[]
}

export interface StructureCost {
  readonly energy: number
  readonly timing: 'once' | 'per-turn'
  readonly turns: number
}

export interface StructureChoice {
  readonly id: ChoiceId
  readonly action: string
  readonly cost?: StructureCost
  readonly failure?: StructureOutcome
  readonly success?: StructureOutcome
}

export interface StoryStructure {
  readonly situation: string
  readonly constraint: string
  readonly choices: readonly StructureChoice[]
  readonly commonSuccess?: readonly StructureEffect[]
  readonly commonFailure?: readonly StructureEffect[]
}

export interface StructureMessage {
  readonly role: 'system' | 'user'
  readonly content: string
}
export interface StructureContext extends Pick<
  ComposedEvent,
  | 'place'
  | 'planet'
  | 'locationName'
  | 'trigger'
  | 'player'
  | 'research'
  | 'artifacts'
  | 'work'
  | 'estimatedTurns'
  | 'outcomes'
> {
  readonly storyType: Choice<StructureKind>
  readonly resolutionMethod: Task
  readonly narrativeContext: NarrativeContext
}
import type {Choice, ComposedEvent, Task} from '../event-composition/types'
import type {NarrativeContext} from '../../game/events/narrative-context'
