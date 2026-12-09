import {PLACES, PRESETS, TASKS, TRIGGERS} from './catalog'
import type {EventDraft} from './types'
interface ChoiceRequest {
  readonly place: EventDraft['place']
  readonly trigger?: EventDraft['trigger']
  readonly preset?: EventDraft['preset']
  readonly task?: EventDraft['task']
}
const preferred = <Entry extends {readonly id: string}>(
  entries: readonly Entry[],
  id: string | undefined,
): Entry => {
  const selected = entries.find((entry) => entry.id === id) ?? entries[0]
  if (selected === undefined) {
    throw new TypeError('Event catalog has no compatible choices')
  }
  return selected
}
export const eventChoices = (requested: ChoiceRequest) => {
  const place = preferred(PLACES, requested.place)
  const triggers = TRIGGERS.filter((entry) => entry.places.includes(place.id))
  const trigger = preferred(triggers, requested.trigger)
  const presets = PRESETS.filter(
    (entry) =>
      entry.places.includes(place.id) &&
      entry.triggers.includes(trigger.id) &&
      entry.tasks.some((task) => place.tasks.includes(task) && trigger.tasks.includes(task)),
  )
  const preset = preferred(presets, requested.preset)
  const tasks = TASKS.filter(
    (entry) =>
      place.tasks.includes(entry.id) &&
      trigger.tasks.includes(entry.id) &&
      preset.tasks.includes(entry.id),
  )
  const task = preferred(tasks, requested.task)
  return {
    presets,
    selection: {place: place.id, preset: preset.id, task: task.id, trigger: trigger.id},
    tasks,
    triggers,
  }
}
export const applyEventChoice = <Key extends 'place' | 'trigger' | 'preset' | 'task'>(
  draft: EventDraft,
  key: Key,
  value: EventDraft[Key],
): EventDraft => {
  const next = {...draft, [key]: value}
  return {...next, ...eventChoices(next).selection}
}
