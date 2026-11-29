import {randomWorldSeed} from '../../../game/generation/random-world-seed'
import {createMemo, createSignal} from 'solid-js'
import {eventLocation} from '../event-location'
import {MAX_SEED} from '../limits'
import {briefChoices} from './brief-choices'
import {randomSetup} from './random-setup'
import type {EventSetup, OutcomeEdit} from './types'
import {ACTION_CHOICE_IDS} from '../story-contract'

const DEFAULT_SEED = 731
const DEFAULT_DEADLINE = 5
export const useEventSetup = (onReplace: (seed: number) => void) => {
  const initial = randomSetup(DEFAULT_SEED)
  const [draft, setDraft] = createSignal(initial)
  const [deadline, setDeadline] = createSignal(DEFAULT_DEADLINE)
  const choices = createMemo(() => briefChoices(draft()))
  const locationName = () => draft().locationName ?? eventLocation(draft().seed, draft().place).name
  const update = <Key extends keyof EventSetup>(key: Key, value: EventSetup[Key]) =>
    setDraft((previous) => {
      const next = {...previous, [key]: value}
      const validCount =
        Number.isInteger(next.choiceCount) &&
        next.choiceCount >= 2 &&
        next.choiceCount <= ACTION_CHOICE_IDS.length + 1
      const ids = validCount ? ACTION_CHOICE_IDS.slice(0, next.choiceCount - 1) : ACTION_CHOICE_IDS
      return {
        ...next,
        outcomeEdits: next.outcomeEdits?.filter(
          (edit) =>
            ids.includes(edit.choiceId) &&
            (edit.kind !== 'failure' || next.failure) &&
            (edit.kind !== 'partial' || next.partial),
        ),
      }
    })
  const updateOutcome = (edit: OutcomeEdit) =>
    setDraft((previous) => ({
      ...previous,
      outcomeEdits: [
        ...(previous.outcomeEdits ?? []).filter(
          (entry) => entry.choiceId !== edit.choiceId || entry.kind !== edit.kind,
        ),
        edit,
      ],
    }))
  const choose = <Key extends 'place' | 'trigger' | 'task'>(key: Key, value: EventSetup[Key]) =>
    setDraft((previous) => {
      const next = {...previous, [key]: value}
      return {...next, ...briefChoices(next).selection}
    })
  const replace = (seed: number) => {
    setDraft(randomSetup(seed))
    setDeadline(DEFAULT_DEADLINE)
    onReplace(seed)
  }
  const seed = (value: number) =>
    Number.isSafeInteger(value) && value >= 0 && value <= MAX_SEED
      ? replace(value)
      : update('seed', value)
  return {
    choices,
    choose,
    deadline,
    draft,
    invalidate: () => setDraft((previous) => ({...previous})),
    locationName,
    randomize: () => replace(randomWorldSeed()),
    seed,
    setDuration: (value: number) => {
      setDeadline(value)
      update('deadline', value)
    },
    setUnlimited: (event: Event & {currentTarget: HTMLInputElement}) =>
      update('deadline', event.currentTarget.checked ? null : deadline()),
    update,
    updateOutcome,
  }
}
