import {explorationSchema} from '../game/exploration-contract'
import {MAXIMUM_JOURNEY_MUTATION_BYTES} from '../game/journey-contract'
import {generateStory} from './event-brief/generate-story'
import type {StoryGenerationResult, StoryProvider} from './event-story/types'
export const explorationStory = async (
  input: unknown,
  provider: StoryProvider,
  signal: AbortSignal,
  reserve?: () => boolean,
): Promise<StoryGenerationResult> => {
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
  const result = await generateStory(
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
    {effectContext: event.context, player: event.player, reserve},
  )
  if (!result.ok) {
    return result
  }
  const submission = JSON.stringify({
    action: {event: event.id, kind: 'story', story: result.story},
    revision: Number.MAX_SAFE_INTEGER,
  })
  return Buffer.byteLength(submission) <= MAXIMUM_JOURNEY_MUTATION_BYTES
    ? result
    : {code: 'output', ok: false}
}
