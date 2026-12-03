import {
  matchesOutcomeFlow,
  type OutcomeStory,
  type SituationStory,
} from '../../experiments/event-composition/story-contract'
import type {ValidComposition} from '../../experiments/event-composition/types'
import type {EffectContext} from '../../game/events/effect-contract'
import {createOutcomeMessages} from './create-outcome-messages'
import {createOutcomeSchema} from './create-outcome-schema'
import {generateNarration} from './generate-narration'
import {outputProblem} from './output-problem'
import type {ChoiceEffects, NarrationResult, StoryProvider, StoryRequestOptions} from './types'
interface OutcomesOptions extends StoryRequestOptions {
  /** 엔진이 검증한 사건과 활성 결과를 제공한다. */
  readonly composition: ValidComposition
  /** 각 분기를 독립 검증할 초기 상태이며 변경하지 않는다. */
  readonly context: EffectContext
  /** 선택 ID와 결과 종류별로 사전 검증한 효과를 제공한다. */
  readonly effects: readonly ChoiceEffects[]
  /** 모든 분기의 원문 생성에 사용할 제공자다. */
  readonly provider: StoryProvider
  /** 공개 도입과 실제 선택을 제공한다. */
  readonly situation: SituationStory
}
export const generateOutcomes = async (
  options: OutcomesOptions,
): Promise<NarrationResult<readonly OutcomeStory[]>> => {
  const {composition, context, effects, provider, situation, signal, onDiagnostic} = options
  const actions = situation.choices.filter((choice) => choice.id !== 'ignore')
  const kinds = composition.event.outcomes.flatMap((outcome) =>
    outcome.kind === 'closed' ? [] : [outcome.kind],
  )
  const keys = new Set(effects.map((plan) => `${plan.choiceId}:${plan.kind}`))
  if (
    keys.size !== effects.length ||
    effects.some(
      (plan) =>
        !matchesOutcomeFlow(
          plan,
          actions.find((choice) => choice.id === plan.choiceId)?.text,
          context,
        ),
    ) ||
    effects.length !== actions.length * kinds.length ||
    !actions.every((choice) => kinds.every((kind) => keys.has(`${choice.id}:${kind}`)))
  ) {
    return outputProblem({phase: 'outcomes', reason: 'coverage'}, onDiagnostic)
  }
  const outcomes: OutcomeStory[] = []
  for (const plan of effects) {
    if (signal.aborted) {
      return {code: signal.reason?.name === 'TimeoutError' ? 'timeout' : 'cancelled', ok: false}
    }
    const choice = actions.find((choice) => choice.id === plan.choiceId)!
    // oxlint-disable-next-line eslint/no-await-in-loop -- Stop before another provider request when a branch fails.
    const result = await generateNarration({
      messages: createOutcomeMessages(composition, situation, context, [plan]),
      onDiagnostic,
      phase: 'outcomes',
      provider,
      schema: createOutcomeSchema([choice], [plan.kind]),
      signal,
    })
    if (!result.ok) {
      return result
    }
    outcomes.push({
      ...result.data.outcomes[plan.choiceId][plan.kind],
      ...plan,
      choiceId: choice.id,
      effects: [...plan.effects],
    })
  }
  return {data: outcomes, ok: true}
}
