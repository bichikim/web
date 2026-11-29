import {explorationSchema} from '../game/exploration-contract'
import {generateStory} from './event-brief/generate-story'
import type {StoryProvider} from './event-story/types'
import type {StoryResult} from '../game/events/story-contract'
export const explorationStory = async (
  input: unknown,
  provider: StoryProvider,
  signal: AbortSignal,
): Promise<StoryResult> => {
  const parsed = explorationSchema.safeParse(input)
  if (!parsed.success || parsed.data.state.kind !== 'pending') {
    return {code: 'input', ok: false}
  }
  const event = parsed.data
  const outcomeEdits = event.plans.map((plan) => {
    const gain = plan.effects.find(
      (effect) =>
        effect.kind === 'quantity' && effect.delta > 0 && !effect.target.startsWith('resolution:'),
    )
    const loss = plan.effects.find((effect) => effect.kind === 'quantity' && effect.delta < 0)
    return {
      choiceId: plan.choiceId,
      gain: gain?.kind === 'quantity' ? {amount: gain.delta, target: gain.target} : null,
      kind: plan.kind,
      loss: loss?.kind === 'quantity' ? {amount: -loss.delta, target: loss.target} : null,
    }
  })
  return generateStory(
    {
      choiceCount: 3,
      deadline: null,
      failure: true,
      failureChance: 50,
      locationName: event.name,
      maximumGain: 3,
      maximumLoss: 2,
      minimumTurns: 0,
      outcomeEdits,
      partial: false,
      place: event.place,
      rate: 1,
      seed: event.seed,
      task: event.method,
      trigger: 'exploration',
      workload: 1,
    },
    provider,
    signal,
    {effectContext: event.context, player: event.player},
  )
}
