import {composeBrief} from './compose-brief'
import type {PlaybackSnapshot} from '../playback-types'
import type {PlayerContext} from '../../../game/events/player-context'

export const downloadBrief = (
  input: unknown,
  snapshot: PlaybackSnapshot | null,
  player: PlayerContext,
): boolean => {
  const result = composeBrief(input, player)
  if (!result.ok) {
    return false
  }
  const url = URL.createObjectURL(
    new Blob(
      [
        JSON.stringify(
          {
            draft: result.draft,
            event: result.event,
            narration: result.narration,
            playback: snapshot,
            player,
          },
          null,
          2,
        ),
      ],
      {type: 'application/json'},
    ),
  )
  const link = globalThis.document.createElement('a')
  link.href = url
  link.download = `event-composition-${result.event.seed}.json`
  link.click()
  URL.revokeObjectURL(url)
  return true
}
