import type {EventArtifact} from '../../../game/events/event-artifacts'
import type {EventPlayerContext} from '../../../game/events/player-context'
import type {NarrativeContext} from '../../../game/events/narrative-context'
import type {
  EffectContext,
  EffectOwner,
  EffectQuantity,
  EventEffect,
  OutcomeEffects,
} from '../../../game/events/effect-contract'
import type {NarrativeChange} from '../../../game/events/outcome-ledger'
import type {
  Choice,
  EventDraft,
  EventPlanet,
  InvalidComposition,
  Place,
  PlaceId,
  Task,
  TaskId,
  TriggerId,
} from '../types'
import type {PlaybackEvent} from '../playback-types'
import type {ACTION_CHOICE_IDS} from '../story-contract'
import type {ResourceDefinition, ResourceNode} from '../../../game/core/resources'
import type {PopulationScale} from '../../../game/core/population-scale'

export interface ResourceMeaning {
  readonly id: ResourceNode | 'research'
  readonly name: string
  readonly targets: readonly string[]
  readonly stage: ResourceDefinition['stage'] | 'progress'
  readonly origin: ResourceDefinition['origin'] | 'knowledge'
  readonly documentation: string
  readonly populationScale: PopulationScale | null
}
export interface NamedResourceAmount {
  readonly id: ResourceNode
  readonly name: string
  readonly amount: number
}
export interface ResourceConversion {
  readonly id: string
  readonly facility: string
  readonly turns: number
  readonly inputs: readonly NamedResourceAmount[]
  readonly outputs: readonly NamedResourceAmount[]
}
export interface ResourceContext {
  readonly definitions: readonly ResourceMeaning[]
  readonly conversions: readonly ResourceConversion[]
  readonly relatedDocuments: readonly {readonly id: string; readonly content: string}[]
  readonly holdings: readonly ResourceHolding[]
  readonly population: PopulationContext | null
}
export interface ResourceHolder {
  readonly id: string
  readonly name: string
  readonly owner: EffectOwner
}
export interface ResourceHolding {
  readonly target: string
  readonly kind: EffectQuantity['kind']
  readonly resource: EffectQuantity['resource']
  readonly value: number
  readonly maximum: number
  readonly holder: ResourceHolder
}
export interface PopulationImpact {
  readonly choiceId: string
  readonly kind: OutcomeEffects['kind']
  readonly target: string
  readonly holder: ResourceHolder
  readonly before: number
  readonly after: number
  readonly delta: number
  readonly transition: 'addition-to-holder' | 'loss-of-existing-members'
}
export interface PopulationContext {
  readonly scale: PopulationScale
  readonly externalResidents: {
    readonly membership: 'not-player-until-joined'
    readonly presence: 'unspecified'
  }
  readonly outcomes: readonly PopulationImpact[]
}

export interface EffectSelection {
  readonly target: string
  readonly amount: number
}
export interface OutcomeEdit {
  readonly choiceId: (typeof ACTION_CHOICE_IDS)[number]
  readonly kind: OutcomeEffects['kind']
  readonly gain: EffectSelection | null
  readonly loss: EffectSelection | null
}

export interface EventSetup extends Omit<EventDraft, 'preset'> {
  readonly choiceCount: number
  readonly maximumGain: number
  readonly maximumLoss: number
  readonly outcomeEdits?: readonly OutcomeEdit[]
}

export interface EffectAmount {
  readonly target: string
  readonly name: string
  readonly delta: number
  readonly maximumChange: number
}

export interface OutcomeCompletion {
  readonly evidence: readonly {
    readonly target: string
    readonly before: number
    readonly after: number
    readonly required: number
  }[]
  readonly scope: 'whole-task'
  readonly status: 'complete' | 'incomplete' | 'untracked'
}
export interface TaskScope {
  readonly condition: string
  readonly coverage: 'all-introduced-task-targets'
  readonly rewardsDefineScope: false
  readonly sharedAcrossChoices: true
  readonly task: TaskId
}
export interface SceneContext {
  readonly boundary: string
  readonly domain:
    | 'surface-or-subsurface'
    | 'planet-atmosphere'
    | 'orbital-space'
    | 'asteroid-field'
    | 'mothership-interior'
  readonly name: string
  readonly place: PlaceId
  readonly planet: EventPlanet | null
  readonly planetRole: 'scene-body' | 'reference-body' | 'none'
}

export interface OfferedOutcome {
  readonly completion: OutcomeCompletion
  readonly choiceId: string
  readonly kind: OutcomeEffects['kind']
  readonly effects: readonly EventEffect[]
  readonly changes: readonly NarrativeChange[]
  readonly amounts: readonly EffectAmount[]
}

export interface EventBrief extends PlaybackEvent {
  readonly place: Place
  readonly planet: EventPlanet | null
  readonly trigger: Choice<TriggerId>
  readonly task: Task
  readonly artifacts: readonly EventArtifact[]
  readonly player: EventPlayerContext
}

export interface StoryBrief {
  readonly language: 'ko'
  readonly context: {
    readonly place: Place
    readonly locationName: string
    readonly planet: EventPlanet | null
    readonly trigger: Choice<TriggerId>
    readonly resolutionMethod: Task
    readonly taskScope: TaskScope
    readonly scene: SceneContext
    readonly player: EventPlayerContext
    readonly artifacts: readonly EventArtifact[]
    readonly research: EventBrief['research']
    readonly narrativeContext: NarrativeContext
    readonly work: EventBrief['work']
  }
  readonly choiceRules: {
    readonly total: number
    readonly actionIds: readonly string[]
    readonly ignoreId: 'ignore'
  }
  readonly outcomes: readonly OfferedOutcome[]
  readonly resourceContext: ResourceContext
}

export interface ValidBrief {
  readonly ok: true
  readonly draft: EventSetup
  readonly event: EventBrief
  readonly context: EffectContext
  readonly narration: StoryBrief
}

export interface InvalidBrief extends Omit<InvalidComposition, 'fields'> {
  readonly fields: readonly (keyof EventSetup)[]
}
export type BriefResult = ValidBrief | InvalidBrief
