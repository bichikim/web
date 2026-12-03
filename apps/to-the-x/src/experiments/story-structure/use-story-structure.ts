import {randomWorldSeed} from '../../game/generation/random-world-seed'
import {type Accessor, createMemo, createSignal} from 'solid-js'
import {DEFAULT_PLAYER, type PlayerContext} from '../../game/events/player-context'
import {MAX_SEED} from '../event-composition/limits'
import type {EventDraft} from '../event-composition/types'
import {eventLocation} from '../event-composition/event-location'
import {STRUCTURE_KINDS} from './catalog'
import {parseStructure} from './contract'
import {createMessages} from './create-messages'
import {randomStructure} from './random-structure'
import {contextDraft} from './context-draft'
import {contextOptions} from './context-options'
import {composeContext} from './compose-context'
import type {StructureKind} from './types'

const INITIAL_SEED = 731
const INITIAL_DEADLINE = 5

export const useStoryStructure = (
  player: Accessor<PlayerContext | null> = () => DEFAULT_PLAYER,
) => {
  const [kind, setKind] = createSignal<StructureKind>('rescue')
  const [draft, setDraft] = createSignal(contextDraft(INITIAL_SEED, kind()))
  const [deadline, setDeadline] = createSignal(INITIAL_DEADLINE)
  const [source, edit] = createSignal(
    JSON.stringify(randomStructure(INITIAL_SEED, kind()), null, 2),
  )
  const options = createMemo(() => contextOptions(kind(), draft().place))
  const context = createMemo(() => {
    const current = player()
    return current === null ? null : composeContext(draft(), current)
  })
  const structure = createMemo(() => parseStructure(source()))
  const input = createMemo(() => {
    const current = structure()
    const metadata = context()
    return current === null || metadata === null
      ? null
      : JSON.stringify(createMessages(current, metadata), null, 2)
  })
  const locationName = () => {
    const current = draft()
    return current.locationName ?? eventLocation(current.seed, current.place).name
  }

  const replace = (next: EventDraft, nextKind: StructureKind) => {
    setKind(nextKind)
    setDraft(next)
    edit(JSON.stringify(randomStructure(next.seed, nextKind), null, 2))
  }
  const chooseKind = (value: string) => {
    const selected = STRUCTURE_KINDS.find((entry) => entry.id === value)
    if (selected !== undefined) {
      const current = draft()
      replace(contextDraft(current.seed, selected.id, current), selected.id)
    }
  }
  const update = <Key extends keyof EventDraft>(key: Key, value: EventDraft[Key]) =>
    setDraft((previous) => ({...previous, [key]: value}))
  const chooseSeed = (value: number) => {
    if (Number.isInteger(value) && value >= 0 && value <= MAX_SEED) {
      replace({...draft(), seed: value}, kind())
    } else {
      update('seed', value)
    }
  }
  const choosePlace = (place: EventDraft['place']) => {
    const current = draft()
    replace(contextDraft(current.seed, kind(), {...current, place}), kind())
  }
  const setDuration = (value: number) => {
    setDeadline(value)
    update('deadline', value)
  }
  const setUnlimited = (event: Event & {currentTarget: HTMLInputElement}) =>
    update('deadline', event.currentTarget.checked ? null : deadline())
  const randomize = () => chooseSeed(randomWorldSeed())
  const invalid = () => context() === null

  return {
    chooseKind,
    choosePlace,
    chooseSeed,
    context,
    deadline,
    draft,
    edit,
    input,
    invalid,
    kind,
    locationName,
    maximumSeed: MAX_SEED,
    options,
    randomize,
    seed: () => draft().seed,
    setDuration,
    setUnlimited,
    source,
    structure,
    update,
  }
}
export type StoryStructureState = ReturnType<typeof useStoryStructure>
