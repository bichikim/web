import {onCleanup, onSettled} from 'solid-js'
import {JOURNEY_PATH, type JourneyReply, type JourneySnapshot} from './game/journey-contract'

const FIRST_RETRY_DELAY = 250
const MAX_RETRY_DELAY = 8000
const SERVER_ERROR = 500
const RATE_LIMITED = 429

const waitToRetry = async (closed: AbortSignal, delay: number): Promise<void> => {
  const signal = AbortSignal.any([closed, AbortSignal.timeout(delay)])
  if (!signal.aborted) {
    await new Promise<void>((resolve) => {
      signal.addEventListener('abort', () => resolve(), {once: true})
    })
  }
}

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
  if (response.status >= SERVER_ERROR || response.status === RATE_LIMITED) {
    throw new Error('Journey request failed')
  }
  return (await response.json()) as JourneyReply | null
}

const followJourney = async (
  token: string,
  signal: AbortSignal,
  revision: () => number | undefined,
  receive: (snapshot: JourneySnapshot, reconnect: boolean) => void,
): Promise<void> => {
  let latest: number | undefined
  let retryDelay = FIRST_RETRY_DELAY
  while (!signal.aborted) {
    const after = latest === undefined ? undefined : Math.max(latest, revision() ?? latest)
    const path = after === undefined ? JOURNEY_PATH : `${JOURNEY_PATH}?after=${after}`
    // Each response determines the next revision before the browser can poll again.
    // eslint-disable-next-line no-await-in-loop
    const message = await requestJourney(path, token, undefined, signal).catch(() => undefined)
    if (signal.aborted) {
      return
    }
    if (message === null) {
      throw new Error('Journey unavailable')
    }
    if (message === undefined) {
      latest = undefined
      // eslint-disable-next-line no-await-in-loop
      await waitToRetry(signal, retryDelay)
      retryDelay = Math.min(MAX_RETRY_DELAY, retryDelay * 2)
    } else {
      receive(message.snapshot, latest === undefined)
      latest = Math.max(after ?? message.snapshot.revision, message.snapshot.revision)
      retryDelay = FIRST_RETRY_DELAY
    }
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
