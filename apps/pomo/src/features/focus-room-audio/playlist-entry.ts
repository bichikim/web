import {hasUniqueIds} from 'src/features/catalog-policy'
import type {PTrack} from './focus-room-playlist/model'

/** Creates stable fallback IDs for legacy playlist occurrences until they are explicitly saved. */
export const createLegacyPlaylistEntryIds = (trackIds: readonly string[]): readonly string[] => {
  const occurrences = new Map<string, number>()

  return trackIds.map((trackId) => {
    const occurrence = occurrences.get(trackId) ?? 0
    occurrences.set(trackId, occurrence + 1)
    return `legacy:${JSON.stringify([trackId, occurrence])}`
  })
}

/** Creates a new identity for a user-added playlist occurrence. */
export const createPlaylistEntryId = (): string => `entry:${globalThis.crypto.randomUUID()}`

/** Checks that entry IDs are a unique, one-to-one list aligned with track IDs. */
export const hasValidPlaylistEntryIds = (
  trackIds: readonly string[],
  entryIds: readonly string[] | undefined,
): entryIds is readonly string[] =>
  entryIds !== undefined &&
  entryIds.length === trackIds.length &&
  entryIds.every((entryId) => entryId.length > 0) &&
  hasUniqueIds(entryIds)

/** Matches older playlists without entry IDs by track occurrence. */
export const matchLegacyQueueEntries = (
  currentTracks: readonly Pick<PTrack, 'id'>[],
  currentEntryIds: readonly string[],
  nextTrackIds: readonly string[],
): readonly string[] => {
  const previousOccurrences = createLegacyPlaylistEntryIds(currentTracks.map(({id}) => id))
  const entriesByOccurrence = new Map(
    previousOccurrences.map((id, index) => [id, currentEntryIds[index]]),
  )
  const nextOccurrences = createLegacyPlaylistEntryIds(nextTrackIds)
  const entries = nextOccurrences.map((id) => entriesByOccurrence.get(id) ?? id)
  return hasValidPlaylistEntryIds(nextTrackIds, entries) ? entries : nextOccurrences
}
