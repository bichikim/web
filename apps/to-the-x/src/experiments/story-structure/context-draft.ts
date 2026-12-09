import type {EventDraft} from '../event-composition/types'
import {contextOptions} from './context-options'
import type {StructureKind} from './types'

export const contextDraft = (
  seed: number,
  kind: StructureKind,
  previous?: EventDraft,
): EventDraft => {
  const options = contextOptions(kind, previous?.place)
  const trigger =
    options.triggers.find((entry) => entry.id === previous?.trigger) ?? options.triggers[0]
  const WORKLOAD = 20
  const RATE = 10
  return {
    deadline: null,
    failure: true,
    minimumTurns: 0,
    partial: false,
    rate: RATE,
    workload: WORKLOAD,
    ...previous,
    place: options.place,
    preset: options.preset,
    seed,
    task: options.task,
    trigger: trigger.id,
  }
}
