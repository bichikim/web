/* eslint-disable no-magic-numbers -- Standard HTTP statuses and limits for accountless rooms. */
import {type IncomingMessage, type ServerResponse} from 'node:http'
import {createDuel} from '../duel/resolve-phase'
import {serveGuide} from './agent-guide'
import {agentRooms} from './agent-rooms'
import {issueHandoff} from './handoff'
import {HostResourceBudget} from './host-resource-budget'
import {serveMcp} from './mcp'
import {type RoomTicket} from './protocol'
import {ReplayResponses} from './replay-responses'
import {createOrderPlacement, type PlaceOrder, type SubmissionResult} from './room-orders'
import {ControlTransferLimit, transferControl} from './room-control'
import {admissionErrors, roomUnavailable, SeatAdmission} from './seat-admission'
import {rejectCrossOriginStream} from './room-sse'
import {type CreateRoomResult, type RoomStore} from './room-store'
import {openStoredStream} from './stored-stream'
import {broadcast, connect, roomLinks, watch, watchPath} from './room-stream'
import {RoomStreamLimits} from './room-stream-limits'
import {Rooms} from './rooms'
import {
  allowsRoomTransport,
  hasRelayedPeer,
  json,
  roomCaller,
  roomHostPolicy,
  roomMutationIssue,
} from './transport'
import {type Room} from './types'

const maxBody = 12_000
const roomRoute = /^\/api\/rooms(?:\/(?<code>[A-Z2-9]{6})(?:\/(?<action>[^/]+))?)?$/u
const watchRoute = /^\/api\/watch\/(?<key>[A-Za-z0-9_-]{32})(?:\/(?<action>events))?$/u
const admissionActions = new Set(['claim', 'join', 'resume'])
const bodyActions = new Set([...admissionActions, 'replay-access', 'submit'])
const roomActions = new Set([
  ...admissionActions,
  'agent.md',
  'control',
  'entry',
  'events',
  'handoff',
  'links',
  'replay',
  'replay-access',
  'replays',
  'reset',
  'seat',
  'submit',
])

class InvalidBody extends Error {}

async function body(request: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Uint8Array[] = []
  let size = 0
  for await (const chunk of request) {
    const data = typeof chunk === 'string' ? Buffer.from(chunk) : (chunk as Uint8Array)
    size += data.length
    if (size > maxBody) {
      throw new InvalidBody('요청이 너무 큽니다.')
    }
    chunks.push(data)
  }
  const value: unknown = parseBody(Buffer.concat(chunks).toString('utf8'))
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new InvalidBody('올바른 요청을 입력하세요.')
  }
  return value as Record<string, unknown>
}

function parseBody(source: string): unknown {
  try {
    return JSON.parse(source || '{}')
  } catch (error) {
    throw new InvalidBody('올바른 요청을 입력하세요.', {cause: error})
  }
}

function authorize(
  request: IncomingMessage,
  room: Room,
  session: string | null,
): RoomTicket | null {
  return room.seats.authorize(request.headers.authorization?.replace(/^Bearer /u, '') ?? session)
}

async function createRoom(
  rooms: Rooms,
  store: RoomStore | undefined,
  request: IncomingMessage,
  reply: Reply,
): Promise<void> {
  await body(request)
  const now = rooms.readTime()
  const caller = roomCaller(request)
  const host: CreateRoomResult = store
    ? await store.create(caller)
    : rooms.atCallerLimit(caller, now)
      ? 'caller-limit'
      : (rooms.create(now, caller) ?? 'capacity')
  if (host === 'caller-limit') {
    reply(429, {message: '대결방을 너무 많이 만들었습니다. 잠시 뒤 다시 시도하세요.'})
  } else if (host === 'capacity') {
    reply(503, {message: '열 수 있는 대결방 수를 초과했습니다.'})
  } else {
    reply(201, host)
  }
}

async function admitBrowser(
  admission: SeatAdmission,
  room: Room | undefined,
  action: string,
  {readBody, request, reply}: RoomRequest,
): Promise<void> {
  const {key} = await readBody()
  const admitted = admission.open(room, {
    caller: roomCaller(request),
    key: typeof key === 'string' ? key : undefined,
    mode: action === 'resume' ? 'handoff' : 'player',
  })
  if ('seat' in admitted) {
    reply(200, admitted.seat)
    if (admitted.kind === 'joined') {
      broadcast(admitted.room)
    }
  } else {
    const {message, status} = admissionErrors[admitted.kind]
    reply(status, {message})
  }
}

async function submitFromBrowser(
  room: Room,
  seat: RoomTicket,
  {readBody, request, placeOrder}: RoomRequest,
): Promise<SubmissionResult> {
  const {base, source, revision} = await readBody()
  if (typeof revision !== 'number' || typeof source !== 'string') {
    return {
      status: 409,
      value: {message: '전투 단계가 바뀌었습니다. 현재 화면에서 다시 제출하세요.'},
    }
  }
  if (base !== undefined && typeof base !== 'string') {
    return {status: 400, value: {message: '기본 전술 코드는 문자열로 입력하세요.'}}
  }
  return placeOrder(room, seat, {
    base,
    caller: roomCaller(request),
    revision,
    source,
  })
}

function resetMatch(room: Room, seat: RoomTicket, reply: Reply): void {
  if (seat.side !== 'wizard' || !room.seats.canControl(seat) || room.duel.phase !== 'ended') {
    reply(409, {message: '종료한 경기에서 방장만 새 판을 시작할 수 있습니다.'})
    return
  }
  const now = room.readTime()
  Object.assign(room, {
    duel: createDuel(),
    handoffs: {},
    history: [],
    lastActiveAt: now,
    match: room.match + 1,
    orders: {},
    scripts: {},
    strategies: {},
  })
  room.revision += 1
  broadcast(room, now)
  reply(200, {ok: true})
}

interface RoomStreams {
  readonly players: RoomStreamLimits
  readonly spectators: RoomStreamLimits
}

type Reply = (status: number, value: unknown) => void

interface RoomRequest {
  readBody: () => Promise<Record<string, unknown>>
  reply: Reply
  store?: RoomStore
  request: IncomingMessage
  replays: ReplayResponses
  response: ServerResponse
  streams: RoomStreams
  url: URL
  placeOrder: PlaceOrder
}

async function seatAction(
  route: string,
  room: Room,
  seat: RoomTicket,
  connection: RoomRequest,
): Promise<void> {
  const {reply, request, response, store, streams, url} = connection
  switch (route) {
    case 'GET events':
      if (rejectCrossOriginStream(request, response)) {
        return
      }
      if (store) {
        await openStoredStream(store, room, {limits: streams.players, response, seat})
        return
      }
      if (!streams.players.open(response, () => connect(response, room, seat))) {
        reply(429, {message: '플레이어 연결 한도에 도달했습니다.'})
      }
      return
    case 'GET seat':
      reply(200, {ok: true})
      return
    case 'GET links':
      reply(200, roomLinks(room, seat))
      return
    case 'POST control':
      transferControl(room, seat)
      reply(200, {ok: true})
      return
    case 'GET replays':
      reply(200, {replays: room.replays.list()})
      return
    case 'GET replay':
      await connection.replays.send(room.replays, seat.side, url.searchParams.get('id'), response)
      return
    case 'POST replay-access': {
      const {id} = await connection.readBody()
      const replayToken =
        typeof id === 'number' ? room.replays.issueAnalysis(id, seat.side, room.readTime()) : null
      if (replayToken) {
        reply(201, {replayToken})
      } else {
        reply(404, {message: '공유할 대결 기록을 찾을 수 없습니다.'})
      }
      return
    }
    case 'POST handoff':
      if (!room.seats.canControl(seat)) {
        reply(403, {message: '조작을 이어받은 뒤 이어하기 링크를 만들 수 있습니다.'})
        return
      }
      if (room.duel.phase === 'ended') {
        reply(409, {message: '진행 중인 결투에서 이어하기 링크를 만들 수 있습니다.'})
        return
      }
      reply(201, {key: issueHandoff(room.handoffs, seat.side, room.readTime())})
      return
    case 'POST submit': {
      const {status, value} = await submitFromBrowser(room, seat, connection)
      reply(status, value)
      return
    }
    case 'POST reset':
      resetMatch(room, seat, reply)
      return
    default:
      reply(405, {message: '이 대결방에서 지원하지 않는 요청입니다.'})
  }
}

async function roomAction(
  action: string | undefined,
  room: Room,
  connection: RoomRequest,
): Promise<void> {
  const {reply, request, response, url} = connection
  const route = `${request.method} ${action}`
  switch (route) {
    case 'GET entry':
      reply(200, {full: room.seats.claimed('opponent'), watchPath: watchPath(room)})
      return
    case 'GET agent.md':
      serveGuide(request, response, room.code)
      return
    default: {
      const session = route === 'GET events' ? url.searchParams.get('session') : null
      const seat = authorize(request, room, session)
      if (seat) {
        await seatAction(route, room, seat, connection)
      } else {
        reply(403, {message: '이 대결방의 플레이어 연결이 필요합니다.'})
      }
    }
  }
}

async function serveWatch(
  rooms: Rooms,
  key: string,
  action: string | undefined,
  {reply, request, response, store, streams}: RoomRequest,
): Promise<void> {
  if (action === 'events' && rejectCrossOriginStream(request, response)) {
    return
  }
  const room = store
    ? await store.access({watchKey: key}, 'read', (stored) => stored)
    : rooms.findByWatchKey(key)
  if (!room) {
    reply(404, {message: '관전할 대결방을 찾을 수 없습니다.'})
  } else if (action === 'events' && store) {
    await openStoredStream(store, room, {limits: streams.spectators, response})
  } else if (action === 'events') {
    if (!streams.spectators.open(response, () => watch(response, room))) {
      reply(429, {message: '관전 연결 한도에 도달했습니다.'})
    }
  } else {
    reply(200, {ok: true})
  }
}

function needsHttps(path: string, request: IncomingMessage): boolean {
  return (
    !hasRelayedPeer(request) &&
    !allowsRoomTransport(request.socket) &&
    (path === '/mcp' || path === '/agent.md' || roomRoute.test(path) || watchRoute.test(path))
  )
}

async function writeRoom(
  store: RoomStore,
  {action, code}: {action?: string; code: string},
  {readBody, reply}: RoomRequest,
  perform: (room: Room | undefined, send: Reply) => Promise<void>,
): Promise<void> {
  if (action !== undefined && bodyActions.has(action)) {
    await readBody()
  }
  let pendingReply: Parameters<Reply> | undefined
  await store.access({code}, 'write', (room) =>
    perform(room, (...args) => {
      pendingReply = args
    }),
  )
  if (pendingReply) {
    reply(...pendingReply)
  }
}

async function serveRoom(
  rooms: Rooms,
  admission: SeatAdmission,
  connection: RoomRequest,
  {code, action}: {code?: string; action?: string},
): Promise<boolean> {
  const {reply, request, response, store} = connection
  if (action && !roomActions.has(action)) {
    return false
  }
  const write = request.method === 'POST'
  if (write) {
    const issue = roomMutationIssue(request)
    if (issue !== null) {
      reply(issue.status, {message: issue.message})
      return true
    }
  }
  async function perform(room: Room | undefined, send: Reply): Promise<void> {
    const current = {...connection, reply: send}
    if (write && action !== undefined && admissionActions.has(action)) {
      await admitBrowser(admission, room, action, current)
    } else if (room) {
      await roomAction(action, room, current)
    } else {
      send(404, {message: roomUnavailable})
    }
  }
  try {
    if (write && code === undefined) {
      await createRoom(rooms, store, request, reply)
    } else if (store && code !== undefined && write) {
      await writeRoom(store, {action, code}, connection, perform)
    } else {
      const room =
        code === undefined
          ? undefined
          : store
            ? await store.access({code}, 'read', (stored) => stored)
            : rooms.get(code)
      await perform(room, reply)
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : '대결방 요청을 처리할 수 없습니다.'
    if (response.headersSent) {
      response.destroy()
    } else if (
      store &&
      !(error instanceof ControlTransferLimit) &&
      !(error instanceof InvalidBody)
    ) {
      console.error('Castline room request', error)
      reply(503, {message: '대결방 요청을 처리할 수 없습니다. 잠시 뒤 다시 시도하세요.'})
    } else {
      reply(error instanceof ControlTransferLimit ? 429 : 400, {message})
    }
  }
  return true
}

interface RoomHandlerOptions {
  /** Extra authorities allowed by the standalone server. Defaults to no extra hosts. */
  readonly hostNames?: readonly string[]
  /** Clock for local rooms. Defaults to the system clock. */
  readonly readTime?: () => number
  /** Shared room storage for Vercel. Defaults to process-local rooms. */
  readonly store?: RoomStore
}

export function createRoomHandler(
  workerEntry: URL,
  resources = new HostResourceBudget(),
  {hostNames = [], readTime, store}: RoomHandlerOptions = {},
) {
  const allowsHost = roomHostPolicy(hostNames)
  const rooms = new Rooms(readTime)
  const placeOrder = createOrderPlacement(store ? undefined : rooms, workerEntry)
  const admission = new SeatAdmission(rooms.readTime)
  const agents = agentRooms(store ?? rooms, placeOrder, resources, admission)
  const replays = new ReplayResponses(resources)
  const streams = {
    players: new RoomStreamLimits(resources),
    spectators: new RoomStreamLimits(resources),
  }
  async function route(
    request: IncomingMessage,
    response: ServerResponse,
    url: URL,
  ): Promise<boolean> {
    if (needsHttps(url.pathname, request)) {
      json(response, 403, {message: '외부 연결에는 HTTPS가 필요합니다.'})
      return true
    }
    if (url.pathname === '/mcp') {
      await serveMcp(request, response, agents, () => body(request)).catch((error: unknown) => {
        if (response.headersSent) {
          response.destroy()
        } else {
          const message = error instanceof Error ? error.message : 'MCP 요청을 처리할 수 없습니다.'
          json(response, 400, {error: {code: -32700, message}, id: null, jsonrpc: '2.0'})
        }
      })
      return true
    }
    if (request.method === 'GET' && url.pathname === '/agent.md') {
      serveGuide(request, response)
      return true
    }
    const reply: Reply = (status, value) => json(response, status, value)
    let input: ReturnType<typeof body> | undefined
    const readBody = () => (input ??= body(request))
    const connection = {
      placeOrder,
      readBody,
      replays,
      reply,
      request,
      response,
      store,
      streams,
      url,
    }
    const watching = watchRoute.exec(url.pathname)?.groups
    if (watching && request.method === 'GET') {
      await serveWatch(rooms, watching.key, watching.action, connection)
      return true
    }
    const match = roomRoute.exec(url.pathname)
    if (!match) {
      return false
    }
    return serveRoom(rooms, admission, connection, match.groups ?? {})
  }

  return async (request: IncomingMessage, response: ServerResponse): Promise<boolean> => {
    const url = URL.parse(request.url ?? '/', 'http://room.invalid')
    if (url === null) {
      json(response, 400, {message: '올바른 요청 URL을 입력하세요.'})
      return true
    }
    if (!hasRelayedPeer(request) && !allowsHost(request.headers.host, request.socket)) {
      json(response, 403, {message: 'Castline 서버에 설정된 호스트 이름을 사용하세요.'})
      return true
    }
    return route(request, response, url)
  }
}
