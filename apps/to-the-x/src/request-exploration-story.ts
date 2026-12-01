import {journeyAuthorization} from './journey-session'
import {EXPLORATION_PATH, type ExplorationEvent} from './game/exploration-contract'
import {type StoryResult, storyResultSchema} from './game/events/story-contract'
export const requestExplorationStory = async (
  event: ExplorationEvent,
  signal: AbortSignal,
): Promise<StoryResult> => {
  try {
    const response = await fetch(EXPLORATION_PATH, {
      body: JSON.stringify(event),
      headers: {'Content-Type': 'application/json', ...journeyAuthorization()},
      method: 'POST',
      signal,
    })
    const result = storyResultSchema.safeParse(await response.json())
    return result.success && response.ok === result.data.ok
      ? result.data
      : {code: 'provider', ok: false}
  } catch {
    return {code: signal.aborted ? 'cancelled' : 'provider', ok: false}
  }
}
