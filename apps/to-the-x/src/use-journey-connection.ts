import {onCleanup, onSettled} from 'solid-js'
import {JOURNEY_PATH, type JourneyReply, type JourneySnapshot} from './game/journey-contract'

export const requestJourney = async (
  path: string,
  token: string | null,
  data?: unknown,
  signal?: AbortSignal,
) => {
  const response = await fetch(path, {
    body: data === undefined ? undefined : JSON.stringify(data),
    headers: {
      ...(data === undefined ? {} : {'Content-Type': 'application/json'}),
      ...(token === null ? {} : {Authorization: `Bearer ${token}`}),
    },
    method: data === undefined ? 'GET' : 'POST',
    signal,
  })
  return (await response.json()) as JourneyReply | null
}

const followJourney = async (
  token: string,
  signal: AbortSignal,
  revision: () => number | undefined,
  receive: (snapshot: JourneySnapshot, reconnect: boolean) => void,
): Promise<void> => {
  let latest: number | undefined
  while (!signal.aborted) {
    const after = latest === undefined ? undefined : Math.max(latest, revision() ?? latest)
    const path = after === undefined ? JOURNEY_PATH : `${JOURNEY_PATH}?after=${after}`
    // Each response determines the next revision before the browser can poll again.
    // eslint-disable-next-line no-await-in-loop
    const message = await requestJourney(path, token, undefined, signal)
    if (signal.aborted) {
      return
    }
    if (message === null) {
      throw new Error('Journey unavailable')
    }
    receive(message.snapshot, latest === undefined)
    latest = Math.max(after ?? message.snapshot.revision, message.snapshot.revision)
  }
}

interface JourneyConnectionOptions {
  readonly revision: () => number | undefined
  readonly receive: (snapshot: JourneySnapshot, reconnect: boolean) => void
  readonly onError: () => void
}

export const useJourneyConnection = (options: JourneyConnectionOptions) => {
  let token: string | null = null
  let connection: AbortController | undefined
  const disconnect = () => connection?.abort()
  const connect = () => {
    disconnect()
    const current = token
    if (current === null || document.visibilityState === 'hidden' || navigator.onLine === false) {
      return
    }
    const controller = new AbortController()
    connection = controller
    const failed = () => {
      if (!controller.signal.aborted) {
        options.onError()
      }
    }
    followJourney(current, controller.signal, options.revision, options.receive).catch(failed)
  }
  const watch = (next: string | null) => {
    token = next
    connect()
  }
  onSettled(() => {
    document.addEventListener('visibilitychange', connect)
    globalThis.addEventListener('online', connect)
    globalThis.addEventListener('offline', disconnect)
    globalThis.addEventListener('pagehide', disconnect)
    globalThis.addEventListener('pageshow', connect)
    return () => {
      document.removeEventListener('visibilitychange', connect)
      globalThis.removeEventListener('online', connect)
      globalThis.removeEventListener('offline', disconnect)
      globalThis.removeEventListener('pagehide', disconnect)
      globalThis.removeEventListener('pageshow', connect)
    }
  })
  onCleanup(disconnect)
  return watch
}
