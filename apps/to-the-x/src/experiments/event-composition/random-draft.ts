import {createRandom} from '../../game/generation/random'
import {PLACES} from './catalog'
import {eventChoices} from './event-choices'
import {COMPOSITION_VERSION} from './limits'
import type {EventDraft} from './types'
const RATE_STEP = 5
const RATE_VARIANTS = 4
const WORK_VARIANTS = 5
const MINIMUM_VARIANTS = 4
const DEADLINE_SLACK = 4
const UNLIMITED_CHANCE = 0.3
const OMIT_FAILURE_CHANCE = 0.3
const OMIT_PARTIAL_CHANCE = 0.4
export const randomDraft = (seed: number): EventDraft => {
  const random = createRandom(seed, `event-composition:${COMPOSITION_VERSION}`)
  const place = PLACES[Math.floor(random() * PLACES.length)]
  const {triggers} = eventChoices({place: place.id})
  const trigger = triggers[Math.floor(random() * triggers.length)]
  const {presets} = eventChoices({place: place.id, trigger: trigger.id})
  const preset = presets[Math.floor(random() * presets.length)]
  const {tasks} = eventChoices({place: place.id, preset: preset.id, trigger: trigger.id})
  const task = tasks[Math.floor(random() * tasks.length)]
  const rate = RATE_STEP + Math.floor(random() * RATE_VARIANTS) * RATE_STEP
  const workload = rate * (1 + Math.floor(random() * WORK_VARIANTS))
  const minimumTurns = Math.floor(random() * MINIMUM_VARIANTS)
  const estimated = Math.max(minimumTurns, Math.ceil(workload / rate))
  const deadline =
    random() < UNLIMITED_CHANCE ? null : estimated + 1 + Math.floor(random() * DEADLINE_SLACK)
  const failure = random() >= OMIT_FAILURE_CHANCE
  const partial = random() >= OMIT_PARTIAL_CHANCE
  return {
    deadline,
    failure,
    minimumTurns,
    partial,
    place: place.id,
    preset: preset.id,
    rate,
    seed,
    task: task.id,
    trigger: trigger.id,
    workload,
  }
}
