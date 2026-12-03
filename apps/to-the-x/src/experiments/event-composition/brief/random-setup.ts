import {createRandom} from '../../../game/generation/random'
import {PLACES} from '../catalog'
import {briefChoices} from './brief-choices'
import type {EventSetup} from './types'

export const randomSetup = (seed: number): EventSetup => {
  const random = createRandom(seed, 'event-brief')
  const place = PLACES[Math.floor(random() * PLACES.length)]
  const options = briefChoices({place: place.id, task: 'analysis', trigger: 'exploration'})
  const task = options.tasks[Math.floor(random() * options.tasks.length)]
  const DEFAULT_MAXIMUM = 10
  const DEFAULT_CHOICES = 3
  const DEFAULT_RATE = 10
  const DEFAULT_WORK = 20
  return {
    choiceCount: DEFAULT_CHOICES,
    deadline: null,
    failure: true,
    maximumGain: DEFAULT_MAXIMUM,
    maximumLoss: DEFAULT_MAXIMUM,
    minimumTurns: 0,
    partial: false,
    place: place.id,
    rate: DEFAULT_RATE,
    seed,
    task: task.id,
    trigger: options.selection.trigger,
    workload: DEFAULT_WORK,
  }
}
