import {type EventStory, storySchema} from './events/story-contract'
import {effectContextSchema, eventEffectSchema} from './events/effect-contract'
import {copyGame} from './state'
import type {GameState} from './types'
export const acceptExplorationStory = (
  state: GameState,
  id: string,
  value: unknown,
): GameState | null => {
  const event = state.explorations?.find((entry) => entry.id === id)
  if (event?.state.kind !== 'pending') {
    return null
  }
  const parsed = storySchema.safeParse(value)
  if (!parsed.success) {
    return null
  }
  const story: EventStory = parsed.data
  if (
    JSON.stringify(effectContextSchema.parse(story.context)) !==
    JSON.stringify(effectContextSchema.parse(event.context))
  ) {
    return null
  }
  if (
    story.outcomes.length !== event.plans.length ||
    !event.plans.every((plan) => {
      const ending = story.outcomes.find(
        (entry) => entry.kind === plan.kind && entry.choiceId === plan.choiceId,
      )
      return (
        ending !== undefined &&
        JSON.stringify(ending.effects.map((effect) => eventEffectSchema.parse(effect))) ===
          JSON.stringify(plan.effects.map((effect) => eventEffectSchema.parse(effect)))
      )
    })
  ) {
    return null
  }
  const next = copyGame(state)
  const target = next.explorations!.find((entry) => entry.id === id)!
  target.state = {
    kind: 'ready',
    story: {
      ...story,
      research:
        story.research === undefined
          ? undefined
          : {...story.research, scale: [...story.research.scale]},
    },
  }
  return next
}
