import {composeEvent} from '../../experiments/event-composition/compose'
import type {StoryResult} from '../../experiments/event-composition/story-contract'
import {createSituationSchema} from './create-situation-schema'
import {generateOutcomes} from './generate-outcomes'
import {createMessages} from './create-messages'
import {generateNarration} from './generate-narration'
import {prepareOutcomeEffects} from './prepare-outcome-effects'
import type {StoryGenerationOptions, StoryProvider} from './types'
import {DEFAULT_PLAYER, playerContextSchema} from '../../game/events/player-context'
export const generateStory = async (
  input: unknown,
  provider: StoryProvider,
  signal: AbortSignal,
  options: StoryGenerationOptions = {},
): Promise<StoryResult> => {
  if (signal.aborted) {
    return {code: 'cancelled', ok: false}
  }
  const {onDiagnostic} = options
  const player = playerContextSchema.safeParse(
    options.player === undefined ? DEFAULT_PLAYER : options.player,
  )
  if (!player.success) {
    return {code: 'input', ok: false}
  }
  const composition = composeEvent(input, player.data)
  if (!composition.ok) {
    return {code: 'input', ok: false}
  }
  const parsed = await generateNarration({
    messages: createMessages(composition.narration),
    onDiagnostic,
    phase: 'situation',
    provider,
    schema: createSituationSchema(composition.narration.choiceRules.frames),
    signal,
  })
  if (!parsed.ok) {
    return parsed
  }
  if (signal.aborted) {
    return {code: 'cancelled', ok: false}
  }
  const effects = await prepareOutcomeEffects(composition, parsed.data, provider, {
    onDiagnostic,
    signal,
  })
  if (!effects.ok) {
    return effects
  }
  if (signal.aborted) {
    return {code: 'cancelled', ok: false}
  }
  const results = await generateOutcomes({
    composition,
    context: effects.context,
    effects: effects.effects,
    onDiagnostic,
    provider,
    signal,
    situation: parsed.data,
  })
  if (!results.ok) {
    return results
  }
  return {
    model: provider.model,
    ok: true,
    story: {
      ...parsed.data,
      artifacts: [...composition.event.artifacts],
      context: effects.context,
      id: crypto.randomUUID(),
      outcomes: [...results.data],
      player: composition.event.player,
      research: composition.event.research,
    },
  }
}
