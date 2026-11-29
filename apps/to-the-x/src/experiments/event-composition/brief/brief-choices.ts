import {PLACES, TASKS, TRIGGERS} from '../catalog'
import type {EventSetup} from './types'

export const briefChoices = (requested: Pick<EventSetup, 'place' | 'trigger' | 'task'>) => {
  const place = PLACES.find((entry) => entry.id === requested.place) ?? PLACES[0]
  const triggers = TRIGGERS.filter((entry) => entry.places.includes(place.id))
  const trigger = triggers.find((entry) => entry.id === requested.trigger) ?? triggers[0]
  const tasks = TASKS.filter(
    (entry) => place.tasks.includes(entry.id) && trigger.tasks.includes(entry.id),
  )
  const task = tasks.find((entry) => entry.id === requested.task) ?? tasks[0]
  return {selection: {place: place.id, task: task.id, trigger: trigger.id}, tasks, triggers}
}
