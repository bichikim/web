import {z} from 'zod'
import {completionEffects} from '../../game/events/completion-effects'
import {createEffectContext} from '../../experiments/event-composition/create-effect-context'
import type {SituationStory} from '../../experiments/event-composition/story-contract'
import type {ValidComposition} from '../../experiments/event-composition/types'
import {type EffectContext, outcomeEffectsSchema} from '../../game/events/effect-contract'
import {validateEffectPlans} from '../../game/events/validate-effect-plans'
import {createEffectMessages} from './create-effect-messages'
import {requestProvider} from './request-provider'
import {createEffectSchema} from './create-effect-schema'
import type {ChoiceEffects, ProviderProblem, StoryProvider, StoryRequestOptions} from './types'
import {parseStoryOutput} from './parse-story-output'
import {outputProblem} from './output-problem'

interface PreparedEffects {
  readonly ok: true
  readonly context: EffectContext
  readonly effects: readonly ChoiceEffects[]
}
export const prepareOutcomeEffects = async (
  composition: ValidComposition,
  situation: SituationStory,
  provider: StoryProvider,
  options: StoryRequestOptions,
): Promise<PreparedEffects | ProviderProblem> => {
  const {onDiagnostic, signal} = options
  const context = createEffectContext(composition.event)
  const expected = composition.event.outcomes.flatMap((outcome) =>
    outcome.kind === 'closed' ? [] : [outcome.kind],
  )
  const schema = createEffectSchema(context, expected, situation.choices, [
    composition.event.hiddenFact,
  ])
  const response = await requestProvider(
    provider,
    createEffectMessages(composition, situation, context),
    signal,
    {onDiagnostic, phase: 'effects', schema: z.toJSONSchema(schema)},
  )
  if (!response.ok) {
    return response
  }
  const selection = parseStoryOutput({
    onDiagnostic,
    phase: 'effects',
    schema,
    text: response.text,
  })
  if (!selection.ok) {
    return selection
  }
  const plans = Object.entries(selection.data.outcomes).flatMap(([choiceId, outcomes]) => {
    const choice = situation.choices.find((entry) => entry.id === choiceId)
    if (choice === undefined) {
      return []
    }
    const prepared = expected.map((kind) => {
      const plan = outcomes[kind]
      const proposals = [plan.gain, plan.loss]
        .filter((effect) => effect !== null)
        .map(({cause, ...details}) => {
          const incident =
            'incident' in details && typeof details.incident === 'string'
              ? details.incident
              : undefined
          const {incident: _, ...effect} = {...details, incident}
          return {cause, effect, incident}
        })
      return {
        effects: [
          ...completionEffects(context, kind),
          ...proposals.map((proposal) => proposal.effect),
        ],
        flow: {
          action: choice.text,
          attempt: plan.flow.attempt,
          change: plan.flow.change,
          impacts: proposals.map((proposal) => ({
            cause: proposal.cause,
            ...(proposal.incident === undefined ? {} : {incident: proposal.incident}),
            target: proposal.effect.target,
          })),
        },
        kind,
      }
    })
    const parsed = outcomeEffectsSchema.safeParse({
      outcomes: prepared.map((plan) => ({effects: plan.effects, kind: plan.kind})),
    })
    return parsed.success && validateEffectPlans(context, parsed.data.outcomes, expected)
      ? prepared.map((plan, index) => ({
          ...plan,
          choiceId,
          effects: parsed.data.outcomes[index].effects,
        }))
      : []
  })
  if (
    plans.length !==
    situation.choices.filter((choice) => choice.id !== 'ignore').length * expected.length
  ) {
    return outputProblem({phase: 'effects', reason: 'effects'}, onDiagnostic)
  }
  return {context, effects: plans, ok: true}
}
