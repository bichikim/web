import {createSignal, onCleanup, onSettled, type Setter} from 'solid-js'
import {FAILURE_MESSAGES} from './game/catalog'
import {homeRuptured} from './game/home-ruptured'
import {JOURNEY_PATH, type JourneySnapshot, type JourneyStart} from './game/journey-contract'
import type {JourneyDayMinutes} from './game/journey-time'
import {encodeSave} from './game/save'
import type {CommanderOrder} from './game/commanders'
import {requestJourney, useJourneyConnection} from './use-journey-connection'
import type {Order, TaskAction} from './game/types'
import {JOURNEY_TOKEN_KEY, savedJourneyToken} from './journey-session'

const LEGACY_KEY = 'to-the-x:auto:v1'
const MANUAL_KEY = 'to-the-x:manual:v1'
const CANNOT_LOAD = '불러올 수 있는 저장 데이터가 아닙니다.'
const readSlot = (key: string) => {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
const writeSlot = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value)
    return true
  } catch {
    return false
  }
}
const restoreSession = (watch: (token: string) => void, load: (save: string) => Promise<void>) => {
  const saved = savedJourneyToken()
  if (saved !== null && saved !== '') {
    watch(saved)
    return saved
  }
  if (saved === null && import.meta.env.DEV) {
    const legacy = readSlot(LEGACY_KEY)
    if (legacy !== null) {
      load(legacy)
    }
  }
  return null
}
const receivedSnapshot = (result: JourneySnapshot) => ({
  ...result,
  clock: {...result.clock, receivedAt: Date.now()},
})
const applySnapshot = (
  result: JourneySnapshot,
  setSnapshot: Setter<JourneySnapshot | undefined>,
  setHomeRupture: Setter<boolean>,
  reconnect: boolean,
) => {
  setSnapshot((previous) => {
    if (
      previous !== undefined &&
      (previous.revision > result.revision || (!reconnect && previous.revision === result.revision))
    ) {
      return previous
    }
    if (previous !== undefined && !homeRuptured(previous.state) && homeRuptured(result.state)) {
      setHomeRupture(true)
    }
    const state = previous?.revision === result.revision ? previous.state : result.state
    return {...receivedSnapshot(result), state}
  })
}

const encodeSnapshot = (snapshot: JourneySnapshot | undefined) =>
  snapshot === undefined ? undefined : encodeSave(snapshot.state, snapshot.clock)

const saveManualSnapshot = (snapshot: JourneySnapshot | undefined) => {
  const saved = encodeSnapshot(snapshot)
  if (saved !== undefined) {
    writeSlot(MANUAL_KEY, saved)
  }
}

export const useGame = () => {
  const [snapshot, setSnapshot] = createSignal<JourneySnapshot>()
  const [notice, setNotice] = createSignal('')
  const [homeRupture, setHomeRupture] = createSignal(false)
  const [revision, setRevision] = createSignal(1)
  const [busy, setBusy] = createSignal(false)
  let token: string | null = null
  let operation: AbortController | undefined
  const begin = () => {
    if (operation !== undefined) {
      return undefined
    }
    operation = new AbortController()
    setBusy(true)
    return operation
  }
  const finish = (current: AbortController) => {
    if (operation === current) {
      operation = undefined
      setBusy(false)
    }
  }
  const abort = () => {
    operation?.abort()
    operation = undefined
  }
  onCleanup(abort)
  const state = () => snapshot()?.state ?? null
  const apply = (result: JourneySnapshot, reconnect = false) =>
    applySnapshot(result, setSnapshot, setHomeRupture, reconnect)
  const watch = useJourneyConnection({
    onError: () => setNotice(CANNOT_LOAD),
    receive: apply,
    revision: () => snapshot()?.revision,
  })
  const launch = async (data: unknown): Promise<void> => {
    const current = begin()
    if (current === undefined) {
      return
    }
    const {signal} = current
    try {
      const result = await requestJourney(JOURNEY_PATH, null, data, signal)
      if (signal.aborted) {
        return
      }
      if (result?.token === undefined) {
        setNotice(CANNOT_LOAD)
        return
      }
      const {token: nextToken} = result
      token = nextToken
      writeSlot(JOURNEY_TOKEN_KEY, nextToken)
      setHomeRupture(false)
      setRevision((previous) => previous + 1)
      setNotice('')
      setSnapshot(receivedSnapshot(result.snapshot))
      watch(nextToken)
    } catch {
      if (!signal.aborted) {
        setNotice(CANNOT_LOAD)
      }
    } finally {
      finish(current)
    }
  }
  const mutate = async (action: unknown): Promise<boolean> => {
    const current = snapshot()
    const id = token
    if (current === undefined || id === null) {
      return false
    }
    const request = begin()
    if (request === undefined) {
      return false
    }
    const {signal} = request
    try {
      const result = await requestJourney(
        JOURNEY_PATH,
        id,
        {action, revision: current.revision},
        signal,
      )
      if (signal.aborted || result === null) {
        return false
      }
      apply(result.snapshot)
      setNotice(result.reason === undefined ? '' : FAILURE_MESSAGES[result.reason])
      return result.reason === undefined
    } catch {
      if (!signal.aborted) {
        setNotice(CANNOT_LOAD)
      }
      return false
    } finally {
      finish(request)
    }
  }
  const restore = async (legacy: string | null) => {
    if (legacy === null) {
      setNotice(CANNOT_LOAD)
    } else {
      await launch({developmentSpeed: snapshot()?.clock.developmentSpeed === true, legacy})
    }
  }
  onSettled(() => {
    token = restoreSession(watch, restore)
  })
  const reset = () => {
    abort()
    watch(null)
    token = null
    writeSlot(JOURNEY_TOKEN_KEY, '')
    setSnapshot(undefined)
    setHomeRupture(false)
    setBusy(false)
    setNotice('')
  }
  return {
    acceptStory: (event: string, story: unknown) => mutate({event, kind: 'story', story}),
    acknowledgeExploration: (event: string) => mutate({event, kind: 'acknowledge'}),
    busy,
    clock: () => snapshot()?.clock,
    commanderOrder: (command: CommanderOrder) => mutate({command, kind: 'commander'}),
    controlPendingOrder: (index: number, action: TaskAction) =>
      mutate({action, index, kind: 'pending-order'}),
    exportSave: () => encodeSnapshot(snapshot()),
    finishHomeRupture: () => setHomeRupture(false),
    homeRupture,
    load: () => restore(readSlot(MANUAL_KEY)),
    notice,
    projected: state,
    queue: (command: Order) => mutate({command, kind: 'order'}),
    reset,
    restore,
    revision,
    save: () => saveManualSnapshot(snapshot()),
    setDayMinutes: (dayMinutes: JourneyDayMinutes) => mutate({dayMinutes, kind: 'day-pace'}),
    setDevelopmentSpeed: (enabled: boolean) => mutate({enabled, kind: 'development-speed'}),
    setNotice,
    setPaused: (paused: boolean) => mutate({kind: 'clock', paused}),
    start: (options: JourneyStart) => launch(options),
    state,
  }
}
export type GameController = ReturnType<typeof useGame>
