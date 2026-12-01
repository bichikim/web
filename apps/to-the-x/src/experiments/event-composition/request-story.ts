import {journeyAuthorization} from '../../journey-session'
import type {EventSetup} from './brief/types'
import {STORY_PATH, type StoryResult, storyResultSchema} from './story-contract'
import type {EventDraft} from './types'
import type {ModelSelection} from './model-contract'
import type {PlayerContext} from '../../game/events/player-context'
export const requestStory = async (
  draft: EventDraft | EventSetup,
  signal: AbortSignal,
  selection: ModelSelection,
  player?: PlayerContext,
): Promise<StoryResult> => {
  try {
    const response = await fetch(STORY_PATH, {
      body: JSON.stringify({draft, selection, ...(player === undefined ? {} : {player})}),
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
