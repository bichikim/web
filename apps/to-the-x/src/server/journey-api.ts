import type {IncomingMessage, ServerResponse} from 'node:http'
import {z} from 'zod'
import {acceptExplorationStory} from '../game/accept-exploration-story'
import {commandSchema} from '../game/command-schema'
import {COMMANDER_ROLES, updateCommanders} from '../game/commanders'
import {createGame} from '../game/create'
import {
  JOURNEY_PATH,
  type JourneyReply,
  MAXIMUM_JOURNEY_MUTATION_BYTES,
} from '../game/journey-contract'
import {JOURNEY_DAY_MINUTES, LEGACY_JOURNEY_DAY} from '../game/journey-time'
import {decodeSave} from '../game/save'
import {type Failure, GALAXY_KINDS, type GameState} from '../game/types'
import {createJourneyPresence} from './journey-presence'
import {journeyCaller} from './journey-caller'
import {createJourneyStore, journeyToken} from './journey-store'
import {
  advanceObservedJourney,
  applyJourneyOrder,
  controlPendingOrder,
  createJourneyTimeline,
  type JourneyTimeline,
  nextJourneyEvent,
  setDevelopmentSpeed,
  setJourneyDayMinutes,
  setJourneyPaused,
  updateJourney,
} from './journey-timeline'
import {readJson} from './read-json'
import {copyGame} from '../game/state'
import {HTTP_STATUS} from './http-status'

const SAVE_BYTES = 2_000_000
const MAX_WAIT = 10_000
const MAX_SIMULTANEOUS_POLLS = 4
const MAX_SEED = 0xffff_ffff
const MAX_IDENTIFIER_LENGTH = 200
const dayMinutesSchema = z.literal(JOURNEY_DAY_MINUTES)
const startSchema = z.object({
  cause: z.enum(['collapse', 'flare', 'war']),
  dayMinutes: dayMinutesSchema.optional(),
  developmentSpeed: z.boolean().optional(),
  galaxy: z.enum(['random', ...GALAXY_KINDS]),
  seed: z.number().int().min(0).max(MAX_SEED),
  startSystem: z.enum(['single', 'close-binary', 'triple', 'random']),
})
const commanderSchema = z.discriminatedUnion('kind', [
  z.object({kind: z.literal('recruit'), role: z.enum(COMMANDER_ROLES)}),
  z.object({
    kind: z.literal('assign'),
    role: z.enum(COMMANDER_ROLES),
    site: z.string().max(MAX_IDENTIFIER_LENGTH).nullable(),
  }),
])
const mutationSchema = z.discriminatedUnion('kind', [
  z.object({command: commandSchema, kind: z.literal('order')}),
  z.object({command: commanderSchema, kind: z.literal('commander')}),
  z.object({
    event: z.string().max(MAX_IDENTIFIER_LENGTH),
    kind: z.literal('story'),
    story: z.unknown(),
  }),
  z.object({event: z.string().max(MAX_IDENTIFIER_LENGTH), kind: z.literal('acknowledge')}),
])
const changeSchema = z.object({
  action: z.union([
    mutationSchema,
    z.object({kind: z.literal('clock'), paused: z.boolean()}),
    z.object({dayMinutes: dayMinutesSchema, kind: z.literal('day-pace')}),
    z.object({enabled: z.boolean(), kind: z.literal('development-speed')}),
    z.object({
      action: z.enum(['abandon', 'pause', 'resume']),
      index: z.number().int().nonnegative(),
      kind: z.literal('pending-order'),
    }),
  ]),
  revision: z.number().int().nonnegative(),
})
const startRequest = z.union([
  startSchema,
  z.object({developmentSpeed: z.boolean().optional(), legacy: z.string().max(SAVE_BYTES)}),
])

const send = (response: ServerResponse, status: number, body: unknown) => {
  if (!response.destroyed) {
    response.writeHead(status, {
      'Cache-Control': 'no-store',
      'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
    })
    response.end(JSON.stringify(body))
  }
}

type StateAction = Exclude<z.infer<typeof mutationSchema>, {readonly kind: 'order'}>
const applyChange = (state: GameState, action: StateAction) => {
  switch (action.kind) {
    case 'commander':
      return {ok: true as const, state: updateCommanders(state, action.command)}
    case 'story': {
      const prepared = acceptExplorationStory(state, action.event, action.story)
      return prepared === null
        ? {ok: false as const, reason: 'unavailable' as const}
        : {ok: true as const, state: prepared}
    }
    case 'acknowledge': {
      const next = copyGame(state)
      const event = next.explorations?.find(({id}) => id === action.event)
      if (event?.state.kind === 'finished') {
        event.state.acknowledged = true
      }
      return {ok: true as const, state: next}
    }
  }
}

const applyJourneyChange = (
  timeline: JourneyTimeline,
  action: z.infer<typeof changeSchema>['action'],
  development: boolean,
) => {
  switch (action.kind) {
    case 'clock':
      return {ok: true as const, timeline: setJourneyPaused(timeline, action.paused)}
    case 'day-pace':
      return {ok: true as const, timeline: setJourneyDayMinutes(timeline, action.dayMinutes)}
    case 'development-speed':
      return development
        ? {ok: true as const, timeline: setDevelopmentSpeed(timeline, action.enabled)}
        : {ok: false as const, reason: 'unavailable' as const}
    case 'order':
      return applyJourneyOrder(timeline, action.command)
    case 'pending-order':
      return controlPendingOrder(timeline, action.index, action.action)
    case 'commander':
      if (timeline.paused) {
        return {ok: false as const, reason: 'busy' as const}
      }
      break
    case 'story':
    case 'acknowledge':
      break
  }
  const result = applyChange(timeline.state, action)
  return result.ok
    ? {
        ok: true as const,
        timeline: updateJourney(timeline, result.state, timeline.clockAt),
      }
    : result
}

const startJourney = (data: z.infer<typeof startRequest>, development: boolean) => {
  const state = 'legacy' in data ? (development ? decodeSave(data.legacy) : null) : createGame(data)
  return state === null
    ? null
    : createJourneyTimeline(state, Date.now(), {
        dayMinutes: 'legacy' in data ? LEGACY_JOURNEY_DAY : data.dayMinutes,
        developmentSpeed: development && data.developmentSpeed === true,
      })
}

const waitForPoll = async (closed: AbortSignal, duration: number): Promise<void> => {
  const signal = AbortSignal.any([closed, AbortSignal.timeout(duration)])
  if (!signal.aborted) {
    await new Promise<void>((ready) => {
      signal.addEventListener('abort', () => ready(), {once: true})
    })
  }
}

const journeyReply = (
  timeline: JourneyTimeline,
  token?: string,
  reason?: Failure,
): JourneyReply => ({
  reason,
  snapshot: {
    clock: {
      cruise: timeline.cruise,
      dayMinutes: timeline.dayMinutes,
      developmentSpeed: timeline.developmentSpeed,
      monthAt: timeline.monthAt,
      paused: timeline.paused,
      pausedOrders: timeline.pausedOrders,
      serverNow: timeline.clockAt,
      workAt: timeline.workAt,
    },
    revision: timeline.revision,
    state: timeline.state,
  },
  token,
})

const createJourney = async (
  store: ReturnType<typeof createJourneyStore>,
  development: boolean,
  request: IncomingMessage,
  response: ServerResponse,
) => {
  const caller = journeyCaller(request, !development && process.env.TO_THE_X_TRUST_PROXY === 'true')
  if (caller === undefined) {
    request.resume()
    send(response, HTTP_STATUS.badRequest, null)
    return
  }
  const body = await readJson(request, development ? SAVE_BYTES : undefined)
  const parsed = startRequest.safeParse(body.ok ? body.data : null)
  if (!parsed.success) {
    send(response, HTTP_STATUS.badRequest, null)
  } else if (!request.aborted && !response.destroyed) {
    const result = store.create(caller, () => startJourney(parsed.data, development))
    switch (result.kind) {
      case 'capacity':
        send(response, HTTP_STATUS.tooManyRequests, null)
        break
      case 'invalid':
        send(response, HTTP_STATUS.badRequest, null)
        break
      case 'created':
        send(response, HTTP_STATUS.ok, journeyReply(result.record, result.token))
        break
    }
  }
}

export const createJourneyHandler = (development: boolean) => {
  const store = createJourneyStore(development)
  const presence = createJourneyPresence()
  const reply = (timeline: JourneyTimeline, token?: string, reason?: Failure) =>
    journeyReply(timeline, token, reason)
  const load = (token: string) => {
    const previous = store.load(token)
    if (previous === undefined) {
      return undefined
    }
    const advanced = advanceObservedJourney(previous, presence.elapsed(token, Date.now()))
    if (advanced === previous) {
      return previous
    }
    const current = store.save(token, advanced) ? advanced : setJourneyPaused(previous, true)
    if (current !== advanced) {
      store.save(token, current)
    }
    if (current.revision !== previous.revision) {
      presence.notify(token)
    }
    return current
  }
  const watch = async (
    token: string,
    timeline: JourneyTimeline,
    request: IncomingMessage,
    response: ServerResponse,
  ) => {
    if (presence.count(token) >= MAX_SIMULTANEOUS_POLLS) {
      send(response, HTTP_STATUS.tooManyRequests, null)
      return
    }
    const wait = new AbortController()
    const now = Date.now()
    const duration = Math.min(MAX_WAIT, Math.max(1, nextJourneyEvent(timeline) - timeline.clockAt))
    presence.join(token, wait, now, now + duration)
    const disconnect = () => wait.abort()
    response.once('close', disconnect)
    try {
      await waitForPoll(wait.signal, duration)
      const current = load(token) ?? timeline
      if (!response.destroyed && !request.aborted) {
        send(response, HTTP_STATUS.ok, reply(current))
      }
    } finally {
      response.off('close', disconnect)
      presence.leave(token, wait)
    }
  }
  const commit = (
    token: string,
    current: JourneyTimeline,
    next: JourneyTimeline,
    response: ServerResponse,
  ) => {
    if (!store.save(token, next)) {
      send(response, HTTP_STATUS.busy, reply(current, undefined, 'capacity'))
      return
    }
    presence.notify(token)
    send(response, HTTP_STATUS.ok, reply(next))
  }
  const mutate = async (request: IncomingMessage, response: ServerResponse, token: string) => {
    if (!store.has(token)) {
      request.resume()
      send(response, HTTP_STATUS.notFound, null)
      return
    }
    const body = await readJson(request, MAXIMUM_JOURNEY_MUTATION_BYTES)
    const change = changeSchema.safeParse(body.ok ? body.data : null)
    if (!change.success) {
      send(response, HTTP_STATUS.badRequest, null)
      return
    }
    const prior = store.load(token)
    const timeline = load(token)
    if (timeline === undefined || prior === undefined) {
      send(response, HTTP_STATUS.notFound, null)
    } else if (
      change.data.revision !== prior.revision &&
      change.data.revision !== timeline.revision
    ) {
      send(response, HTTP_STATUS.busy, reply(timeline, undefined, 'busy'))
    } else {
      const result = applyJourneyChange(timeline, change.data.action, development)
      if (result.ok) {
        commit(token, timeline, result.timeline, response)
      } else {
        send(response, HTTP_STATUS.busy, reply(timeline, undefined, result.reason))
      }
    }
  }
  return async (request: IncomingMessage, response: ServerResponse): Promise<boolean> => {
    const url = new URL(request.url ?? '/', 'http://localhost')
    if (url.pathname !== JOURNEY_PATH) {
      return false
    }
    const {origin} = request.headers
    if (
      origin !== undefined &&
      origin !== `http://${request.headers.host}` &&
      origin !== `https://${request.headers.host}`
    ) {
      send(response, HTTP_STATUS.forbidden, null)
      return true
    }
    const token = journeyToken(request.headers.authorization)
    if (request.method === 'POST' && token === undefined) {
      await createJourney(store, development, request, response)
      return true
    }

    if (token === undefined) {
      send(response, HTTP_STATUS.unauthorized, null)
      return true
    }
    if (request.method === 'GET') {
      const timeline = load(token)
      if (timeline === undefined) {
        send(response, HTTP_STATUS.notFound, null)
      } else if (url.searchParams.get('after') === String(timeline.revision)) {
        await watch(token, timeline, request, response)
      } else {
        send(response, HTTP_STATUS.ok, reply(timeline))
      }
      return true
    }
    if (request.method === 'POST') {
      await mutate(request, response, token)
      return true
    }
    send(response, HTTP_STATUS.methodNotAllowed, null)
    return true
  }
}
