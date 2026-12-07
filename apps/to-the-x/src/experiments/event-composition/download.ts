import {COMPOSITION_VERSION} from './limits'
import {composeEvent} from './compose'
import type {PlaybackSnapshot} from './playback-types'
import {DEFAULT_PLAYER, type PlayerContext} from '../../game/events/player-context'
export const downloadComposition = (
  input: unknown,
  snapshot: PlaybackSnapshot | null = null,
  player: PlayerContext = DEFAULT_PLAYER,
): boolean => {
  const result = composeEvent(input, player)
  if (!result.ok) {
    return false
  }
  const artifact = {
    draft: result.draft,
    event: result.event,
    narration: result.narration,
    player,
    version: COMPOSITION_VERSION,
    ...(snapshot === null ? {} : {playback: snapshot}),
  }
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(artifact, null, 2)], {type: 'application/json'}),
  )
  const link = globalThis.document.createElement('a')
  link.href = url
  link.download = `event-composition-${result.event.seed}.json`
  link.click()
  URL.revokeObjectURL(url)
  return true
}
