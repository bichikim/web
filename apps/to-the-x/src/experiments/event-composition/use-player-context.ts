import {createSignal} from 'solid-js'
import {
  type DecisionInput,
  DEFAULT_PLAYER,
  type PlayerContext,
  playerContextSchema,
} from '../../game/events/player-context'
import {recordDecision} from '../../game/events/record-decision'
import {readPlayerContext, storePlayerContext} from './stored-player-context'

const STORAGE_KEY = 'to-the-x.experiments.event-composition.context'
const readStored = (): PlayerContext => {
  try {
    return readPlayerContext(globalThis.localStorage?.getItem(STORAGE_KEY))
  } catch {
    return DEFAULT_PLAYER
  }
}
const persist = (value: PlayerContext) => {
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, storePlayerContext(value))
  } catch {
    /* Storage is optional for the current experiment. */
  }
}
const narrativeKey = (value: PlayerContext) =>
  JSON.stringify({...value, current: {...value.current, research: {}}})
export interface UsePlayerContextProps {
  readonly onInvalidate?: () => void
}
export const usePlayerContext = (props: UsePlayerContextProps = {}) => {
  const initial = readStored()
  const [value, setValue] = createSignal(initial)
  const [form, setForm] = createSignal(initial)
  const [failed, setFailed] = createSignal(false)
  let recorded: string | null = null
  const edit = (next: PlayerContext) => {
    setForm(next)
    const parsed = playerContextSchema.safeParse(next)
    if (!parsed.success) {
      setFailed(true)
      return
    }
    const invalidate = narrativeKey(value()) !== narrativeKey(parsed.data)
    setValue(parsed.data)
    setFailed(false)
    persist(parsed.data)
    if (invalidate) {
      props.onInvalidate?.()
    }
  }
  const record = (decision: DecisionInput | null | undefined) => {
    if (decision === null || decision === undefined || decision.id === recorded || failed()) {
      return
    }
    recorded = decision.id
    const next = recordDecision(value(), decision)
    setValue(next)
    setForm(next)
    persist(next)
  }
  return {edit, failed, form, record, value}
}
