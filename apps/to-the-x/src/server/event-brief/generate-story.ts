import {composeBrief} from '../../experiments/event-composition/brief/compose-brief'
import {storySchema} from '../../experiments/event-composition/story-contract'
import {DEFAULT_PLAYER, playerContextSchema} from '../../game/events/player-context'
import {generateNarration} from '../event-story/generate-narration'
import type {
  StoryGenerationOptions,
  StoryGenerationResult,
  StoryProvider,
} from '../event-story/types'
import {createMessages} from './create-messages'
import {createSchema} from './create-schema'

export const generateStory = async (
  input: unknown,
  provider: StoryProvider,
  signal: AbortSignal,
  options: StoryGenerationOptions = {},
): Promise<StoryGenerationResult> => {
  if (signal.aborted) {
    return {code: 'cancelled', ok: false}
  }
  const player = playerContextSchema.safeParse(options.player ?? DEFAULT_PLAYER)
  if (!player.success) {
    return {code: 'input', ok: false}
  }
  const composition = composeBrief(input, player.data, options.effectContext)
  if (!composition.ok) {
    return {code: 'input', ok: false}
  }
  if (options.reserve?.() === false) {
    return {code: 'budget', ok: false}
  }
  const generated = await generateNarration({
    messages: createMessages(composition.narration),
    onDiagnostic: options.onDiagnostic,
    phase: 'outcomes',
    provider,
    schema: createSchema(composition.narration),
    signal,
  })
  if (!generated.ok) {
    return generated
  }
  const story = storySchema.safeParse({
    ...generated.data,
    artifacts: composition.event.artifacts,
    context: composition.context,
    id: crypto.randomUUID(),
    outcomes: generated.data.outcomes.map((ending) => ({
      ...ending,
      effects: composition.narration.outcomes.find(
        (plan) => plan.choiceId === ending.choiceId && plan.kind === ending.kind,
      )?.effects,
    })),
    player: composition.event.player,
    research: composition.event.research,
  })
  return story.success
    ? {model: provider.model, ok: true, story: story.data}
    : {code: 'output', ok: false}
}
