import {createNameGenerator} from '../../game/generation/names'
import {COMPOSITION_VERSION} from './limits'
import {eventPlanet} from './planet'
import type {EventLocation, PlaceId} from './types'
export const eventLocation = (seed: number, place: PlaceId, customName?: string): EventLocation => {
  const generated = eventPlanet(seed, place)
  const name =
    customName ??
    generated?.name ??
    createNameGenerator(seed, `event-location:${place}:${COMPOSITION_VERSION}`)(0)
  return {name, planet: generated === null ? null : {...generated, name}}
}
