import {PLACES, PRESETS, TRIGGERS} from '../event-composition/catalog'
import type {PlaceId} from '../event-composition/types'
import {STRUCTURE_KINDS} from './catalog'
import type {StructureKind} from './types'

export const contextOptions = (kind: StructureKind, place: PlaceId = 'rocky') => {
  const selected = STRUCTURE_KINDS.find((entry) => entry.id === kind)
  const preset = PRESETS.find((entry) => entry.id === selected?.preset)
  if (selected === undefined || preset === undefined) {
    throw new TypeError('Expected a configured structure kind')
  }
  const places = PLACES.filter(
    (entry) => preset.places.includes(entry.id) && entry.tasks.includes(selected.task),
  )
  const active = places.find((entry) => entry.id === place) ?? places[0]
  const triggers = TRIGGERS.filter(
    (entry) =>
      entry.places.includes(active.id) &&
      entry.tasks.includes(selected.task) &&
      preset.triggers.includes(entry.id),
  )
  return {place: active.id, places, preset: selected.preset, task: selected.task, triggers}
}
