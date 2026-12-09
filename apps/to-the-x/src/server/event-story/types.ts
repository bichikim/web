import type {EffectContext, OutcomeEffects} from '../../game/events/effect-contract'
import type {ModelSelection} from '../../experiments/event-composition/model-contract'
import type {OutcomeFlow, StoryResult} from '../../experiments/event-composition/story-contract'
import type {z} from 'zod'
export interface OllamaProvider {
  readonly kind: 'ollama'
  readonly model: string
  readonly url: string
}
export interface OpenRouterProvider {
  readonly kind: 'openrouter'
  readonly model: string
  readonly apiKey: string
}
export interface OpenAIProvider {
  readonly kind: 'openai'
  readonly model: string
  readonly apiKey: string
}
export type StoryProvider = OllamaProvider | OpenRouterProvider | OpenAIProvider
export interface StoryConfiguration {
  readonly entries: readonly StoryProvider[]
  readonly selection: ModelSelection | null
}
export interface StoryMessage {
  readonly role: 'system' | 'user'
  readonly content: string
}
export interface ProviderText {
  readonly ok: true
  readonly text: string
}
export interface ProviderProblem {
  readonly ok: false
  readonly code: 'provider' | 'output' | 'cancelled' | 'timeout'
}
export type ProviderResult = ProviderText | ProviderProblem
export interface ProviderRequest {
  readonly body: unknown
  readonly headers: Record<string, string>
  readonly url: string
}

export type StoryPhase = 'situation' | 'effects' | 'outcomes'
export interface NarrationField {
  readonly path: string
  readonly text: string
}
export interface NarrationIssue {
  readonly code: 'language' | 'duplicate-choice'
  readonly path: string
  readonly quote: string
  readonly reason: string
}
export interface StoryDiagnostic {
  readonly phase: StoryPhase
  readonly reason:
    | 'json'
    | 'schema'
    | 'coverage'
    | 'effects'
    | 'narration'
    | 'provider-output'
    | 'provider-http'
    | 'provider-transport'
  readonly details?: readonly string[]
}
export type StoryDiagnostics = (diagnostic: StoryDiagnostic) => void
interface StoryBudgetExhausted {
  readonly code: 'budget'
  readonly ok: false
}
export type StoryGenerationResult = StoryResult | StoryBudgetExhausted
export interface StoryGenerationOptions {
  readonly effectContext?: EffectContext
  readonly player?: unknown
  readonly onDiagnostic?: StoryDiagnostics
  /** Reserves one provider attempt after validation. False leaves generation unstarted. */
  readonly reserve?: () => boolean
}
export interface StoryRequestOptions {
  readonly signal: AbortSignal
  readonly onDiagnostic?: StoryDiagnostics
}
export interface NarrationOptions<Output> extends StoryRequestOptions {
  readonly provider: StoryProvider
  readonly messages: readonly StoryMessage[]
  readonly phase: 'situation' | 'outcomes'
  readonly schema: z.ZodType<Output>
}
export interface NarrationSuccess<Output> {
  readonly ok: true
  readonly data: Output
}
export type NarrationResult<Output> = NarrationSuccess<Output> | ProviderProblem
export interface StoryFormat {
  readonly phase: StoryPhase
  readonly schema?: Readonly<Record<string, unknown>>
  readonly onDiagnostic?: StoryDiagnostics
}

export interface ChoiceEffects extends OutcomeEffects {
  readonly choiceId: string
  readonly flow?: OutcomeFlow
}
