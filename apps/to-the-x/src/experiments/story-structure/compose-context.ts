import {composeEvent} from '../event-composition/compose'
import type {EventDraft} from '../event-composition/types'
import {createNarrativeContext} from '../../game/events/narrative-context'
import type {PlayerContext} from '../../game/events/player-context'
import type {StructureContext} from './types'
import {STRUCTURE_KINDS} from './catalog'

export const composeContext = (
  draft: EventDraft,
  player: PlayerContext,
): StructureContext | null => {
  const composition = composeEvent(draft, player)
  const storyType = STRUCTURE_KINDS.find(
    (entry) => entry.preset === draft.preset && entry.task === draft.task,
  )
  if (!composition.ok || storyType === undefined) {
    return null
  }
  const {event} = composition
  return {
    artifacts: event.artifacts,
    estimatedTurns: event.estimatedTurns,
    locationName: event.locationName,
    narrativeContext: createNarrativeContext({
      actor: null,
      location: event.locationName,
      player: event.player,
      requirements: event.task.requirements,
    }),
    outcomes: event.outcomes,
    place: event.place,
    planet: event.planet,
    player: event.player,
    research: event.research,
    resolutionMethod: event.task,
    storyType: {id: storyType.id, name: storyType.name},
    trigger: event.trigger,
    work: event.work,
  }
}
