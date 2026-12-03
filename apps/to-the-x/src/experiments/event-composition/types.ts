import type {ArtifactTarget, EventPlace} from '../../game/events/artifact-catalog'
import type {COMPOSITION_VERSION} from './limits'
import type {EventPlayerContext, EventTask} from '../../game/events/player-context'
import type {EventArtifact, EventTrigger} from '../../game/events/event-artifacts'
import type {ResearchAdjustment} from '../../game/events/research-chances'
import type {NarrativeContext} from '../../game/events/narrative-context'
export type PlaceId = EventPlace
export type TaskId = EventTask
export type TriggerId = EventTrigger
export type PresetId =
  | 'machine'
  | 'imbalance'
  | 'automation'
  | 'memory'
  | 'debt'
  | 'quarantine'
  | 'stewardship'
  | 'signal'
  | 'testimony'
  | 'rescue'
  | 'promise'
  | 'return'
  | 'boundary'
  | 'migration'
  | 'commons'
  | 'trade'
  | 'dependency'
  | 'echo'
  | 'sleepers'
  | 'biosignature'
  | 'mirror'
  | 'inheritance'
  | 'quiet'
  | 'beacon'
export interface Choice<Id extends string> {
  readonly id: Id
  readonly name: string
}
export interface Place extends Choice<PlaceId> {
  readonly tasks: readonly TaskId[]
}
export type PlanetKind = 'rocky' | 'icy' | 'gas-giant'
export interface EventPlanet {
  readonly id: string
  readonly name: string
  readonly kind: PlanetKind
  readonly kindName: string
}
export interface Trigger extends Choice<TriggerId> {
  readonly places: readonly PlaceId[]
  readonly tasks: readonly TaskId[]
}
export interface KnowledgeCompletion {
  readonly kind: 'knowledge'
}
export interface ExecutionCompletion {
  readonly kind: 'execution'
  readonly condition: string
}
export type TaskCompletion = KnowledgeCompletion | ExecutionCompletion
export interface Task extends Choice<TaskId> {
  readonly completion: TaskCompletion
  readonly unit: string
  readonly requirements: readonly string[]
}
export interface Preset extends Choice<PresetId> {
  readonly artifactTargets: readonly ArtifactTarget[]
  readonly priorities: readonly [string, string]
  readonly commitments?: readonly [string, string]
  readonly taskCommitments?: Readonly<Partial<Record<TaskId, readonly [string, string]>>>
  readonly places: readonly PlaceId[]
  readonly triggers: readonly TriggerId[]
  readonly tasks: readonly TaskId[]
  readonly actors: readonly string[]
  readonly clues: readonly string[]
  readonly taskFacts?: Readonly<Partial<Record<TaskId, string>>>
  readonly taskPriorities?: Readonly<Partial<Record<TaskId, readonly [string, string]>>>
  readonly tensions: readonly string[]
  readonly question: string
  readonly publicFact: string
  readonly hiddenFact: string
  readonly informationRisk?: string
}
export interface EventDraft {
  readonly seed: number
  readonly locationName?: string
  readonly failureChance?: number
  readonly partialChance?: number
  readonly place: PlaceId
  readonly trigger: TriggerId
  readonly preset: PresetId
  readonly task: TaskId
  readonly workload: number
  readonly rate: number
  readonly minimumTurns: number
  readonly deadline: number | null
  readonly partial: boolean
  readonly failure: boolean
}
export type OutcomeKind = 'success' | 'partial' | 'failure' | 'closed'
export interface CompletionCondition {
  readonly kind: 'completion'
  readonly fraction: number
  readonly minimumTurns: number
  readonly deadline: number | null
}
export interface ExitCondition {
  readonly kind: 'expiry'
  readonly fraction: number
  readonly deadline: number | null
}
export interface Outcome {
  readonly kind: OutcomeKind
  readonly condition: CompletionCondition | ExitCondition
  readonly chance: number | null
}
export interface EventLocation {
  readonly name: string
  readonly planet: EventPlanet | null
}
export interface ComposedEvent {
  readonly artifacts: readonly EventArtifact[]
  readonly player: EventPlayerContext
  readonly research: ResearchAdjustment
  readonly version: typeof COMPOSITION_VERSION
  readonly seed: number
  readonly place: Place
  readonly planet: EventPlanet | null
  readonly locationName: string
  readonly trigger: Choice<TriggerId>
  readonly preset: Preset
  readonly task: Task
  readonly actor: string | null
  readonly hiddenFact: string
  readonly estimatedTurns: number
  readonly work: {
    readonly amount: number
    readonly perTurn: number
    readonly minimumTurns: number
    readonly deadline: number | null
  }
  readonly outcomes: readonly Outcome[]
}
export interface NarrationAction {
  readonly id: 'resolve' | 'ignore'
  readonly task: string
  readonly workload: number
  readonly unit: string
  readonly perTurn: number
  readonly minimumTurns: number
  readonly requirements: readonly string[]
}
export interface NarrationFrame {
  readonly id: string
  readonly priority: string
  readonly commitment?: string
}
export interface NarrationInput {
  readonly completion: TaskCompletion
  readonly choiceRules: {
    readonly frames: readonly NarrationFrame[]
    readonly actionIds: readonly string[]
    readonly minimumActions: number
    readonly ignoreId: 'ignore'
  }
  readonly narrativeContext: NarrativeContext
  readonly artifacts: readonly EventArtifact[]
  readonly player: EventPlayerContext
  readonly research: ResearchAdjustment
  readonly question: string
  readonly phase: 'situation'
  readonly language: 'ko'
  readonly location: string
  readonly place: PlaceId
  readonly planet: EventPlanet | null
  readonly actor: string | null
  readonly facts: readonly string[]
  readonly deadline: number | null
  readonly actions: readonly NarrationAction[]
  readonly instructions: readonly string[]
}
export type CompositionIssue = 'input' | 'deadline' | 'compatibility'
export interface ValidationProblem {
  readonly issue: CompositionIssue
  readonly fields: readonly (keyof EventDraft)[]
}
export interface InvalidComposition {
  readonly ok: false
  readonly issues: readonly CompositionIssue[]
  readonly fields: readonly (keyof EventDraft)[]
}
export interface ValidComposition extends ValidDraft {
  readonly event: ComposedEvent
  readonly narration: NarrationInput
}
export interface ValidDraft {
  readonly ok: true
  readonly draft: EventDraft
}
export type DraftValidation = ValidDraft | InvalidComposition
export type CompositionResult = ValidComposition | InvalidComposition
