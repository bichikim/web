import {randomWorldSeed} from '../../game/generation/random-world-seed'
import {createMemo, createSignal} from 'solid-js'
import {applyEventChoice, eventChoices} from './event-choices'
import {eventLocation} from './event-location'
import {MAX_SEED} from './limits'
import {randomDraft} from './random-draft'
import type {EventDraft} from './types'

const DEFAULT_SEED = 731
const DEFAULT_DEADLINE = 5
export interface UseEventDraftProps {
  readonly onReplace?: (seed: number) => void
}
export const useEventDraft = (props: UseEventDraftProps = {}) => {
  const initial = randomDraft(DEFAULT_SEED)
  const [draft, setDraft] = createSignal(initial)
  const [deadline, setDeadline] = createSignal(initial.deadline ?? DEFAULT_DEADLINE)
  const choices = createMemo(() => eventChoices(draft()))
  const locationName = () => draft().locationName ?? eventLocation(draft().seed, draft().place).name
  const update = <Key extends keyof EventDraft>(key: Key, value: EventDraft[Key]) =>
    setDraft((previous) => ({...previous, [key]: value}))
  const choose = <Key extends 'place' | 'trigger' | 'preset' | 'task'>(
    key: Key,
    value: EventDraft[Key],
  ) => setDraft((previous) => applyEventChoice(previous, key, value))
  const replace = (seed: number) => {
    const next = randomDraft(seed)
    setDraft(next)
    setDeadline(next.deadline ?? DEFAULT_DEADLINE)
    props.onReplace?.(seed)
  }
  const seed = (value: number) => {
    if (Number.isSafeInteger(value) && value >= 0 && value <= MAX_SEED) {
      replace(value)
    } else {
      update('seed', value)
    }
  }
  const randomize = () => replace(randomWorldSeed())
  const setDuration = (value: number) => {
    setDeadline(value)
    update('deadline', value)
  }
  const setUnlimited = (event: Event & {currentTarget: HTMLInputElement}) =>
    update('deadline', event.currentTarget.checked ? null : deadline())
  const invalidate = () => setDraft((previous) => ({...previous}))
  return {
    choices,
    choose,
    deadline,
    draft,
    invalidate,
    locationName,
    randomize,
    seed,
    setDuration,
    setUnlimited,
    update,
  }
}
