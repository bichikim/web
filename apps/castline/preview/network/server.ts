/* eslint-disable no-magic-numbers -- Standard HTTP statuses and limits for accountless rooms. */
import {type IncomingMessage, type ServerResponse} from 'node:http'
import {type Plugin, type PreviewServer, type ViteDevServer} from 'vite'
import {createDuel} from '../duel/resolve-phase'
import {serveGuide} from './agent-guide'
import {AGENT_IDLE_MS} from './agent-presence'
import {agentLog, agentState} from './agent-state'
import {issueHandoff} from './handoff'
import {HostResourceBudget} from './host-resource-budget'
import {type AgentAccess, type AgentReplayAccess, type AgentRooms, serveMcp} from './mcp'
import {type RoomTicket} from './protocol'
import {recordedLog} from './replay'
import {createOrderPlacement, type PlaceOrder, type SubmissionResult} from './room-orders'
import {ControlTransferLimit, transferControl} from './room-control'
import {SeatAdmission} from './seat-admission'
import {
  broadcast,
  broadcastPresence,
  connect,
  roomLinks,
  seatConnected,
  snapshot,
  watch,
  watchPath,
} from './room-stream'
import {RoomStreamLimits} from './room-stream-limits'
import {RoomWaits} from './room-waits'
import {Rooms} from './rooms'
import {allowsRoomOrigin, allowsRoomTransport} from './transport'
import {type Room} from './types'

const maxBody = 12_000
const roomRoute = /^\/api\/rooms(?:\/(?<code>[A-Z2-9]{6})(?:\/(?<action>[^/]+))?)?$/u
const watchRoute = /^\/api\/watch\/(?<key>[A-Za-z0-9_-]{32})(?:\/(?<action>events))?$/u
const admissionActions = new Set(['claim', 'join', 'resume'])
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

function json(response: ServerResponse, status: number, value: unknown): void {
  response.writeHead(status, {
    'cache-control': 'no-store',
    'content-type': 'application/json; charset=utf-8',
  })
  response.end(JSON.stringify(value))
}

async function body(request: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Uint8Array[] = []
  let size = 0
  for await (const chunk of request) {
    const data = typeof chunk === 'string' ? Buffer.from(chunk) : (chunk as Uint8Array)
    size += data.length
    if (size > maxBody) {
      throw new Error('요청이 너무 큽니다.')
    }
    chunks.push(data)
  }
  const value: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('올바른 요청을 입력하세요.')
  }
  return value as Record<string, unknown>
}

function authorize(
  request: IncomingMessage,
  room: Room,
  session: string | null,
): RoomTicket | null {
  return room.seats.authorize(request.headers.authorization?.replace(/^Bearer /u, '') ?? session)
}

function roomMutationIssue(request: IncomingMessage) {
  if (!allowsRoomOrigin(request.headers, request.socket)) {
    return {message: 'Castline 페이지에서 요청하세요.', status: 403}
  }
  const mediaType = request.headers['content-type']?.split(';', 1)[0]?.trim().toLowerCase()
  return mediaType === 'application/json'
    ? null
    : {message: '대결방 변경에는 JSON 요청이 필요합니다.', status: 415}
}

async function createRoom(
  rooms: Rooms,
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  await body(request)
  const now = Date.now()
  const caller = request.socket.remoteAddress ?? ''
  if (rooms.atCallerLimit(caller, now)) {
    json(response, 429, {message: '대결방을 너무 많이 만들었습니다. 잠시 뒤 다시 시도하세요.'})
    return
  }
  const host = rooms.create(now, caller)
  if (host === null) {
    json(response, 503, {message: '열 수 있는 대결방 수를 초과했습니다.'})
    return
  }
  json(response, 201, host)
}

const admissionErrors = {
  invalid: {message: '이 대결방의 참전 링크를 확인하세요.', status: 403},
  invalidHandoff: {
    message: '이어하기 링크가 만료됐거나 이미 사용됐습니다. 새 링크를 받으세요.',
    status: 410,
  },
  limited: {message: '복구 요청이 너무 많습니다. 잠시 뒤 다시 시도하세요.', status: 429},
  tooManyFailures: {message: '입장 요청이 너무 많습니다. 잠시 뒤 다시 시도하세요.', status: 429},
}

async function admitBrowser(
  admission: SeatAdmission,
  code: string,
  action: string,
  {request, response}: RoomRequest,
): Promise<void> {
  const {key} = await body(request)
  const admitted = admission.open(code, {
    caller: request.socket.remoteAddress ?? '',
    key: typeof key === 'string' ? key : undefined,
    mode: action === 'resume' ? 'handoff' : 'player',
  })
  if ('seat' in admitted) {
    json(response, 200, admitted.seat)
    if (admitted.kind === 'joined') {
      broadcast(admitted.room)
    }
  } else {
    const {message, status} = admissionErrors[admitted.kind]
    json(response, status, {message})
  }
}

const seatRequired = '이 대결방의 자리 토큰이 필요합니다.'

function readAgent(room: Room, seat: RoomTicket) {
  if (!room.seats.authorize(seat.token)) {
    throw new Error(seatRequired)
  }
  return agentState(snapshot(room, seat, room.history.slice(-1)), room.changes.cursor)
}

function attachAgent(
  {room, seat}: {room: Room; seat: RoomTicket},
  announcement: 'entry' | 'presence' = 'presence',
): void {
  const now = Date.now()
  const wasConnected = seatConnected(room, seat.side, now)
  room.agents.set(seat.token, now + AGENT_IDLE_MS)
  if (room.seats.canControl(seat)) {
    room.lastActiveAt = now
    if (announcement === 'entry') {
      broadcast(room)
    } else if (!wasConnected) {
      broadcastPresence(room)
    }
  }
}

function agentRooms(
  rooms: Rooms,
  placeOrder: PlaceOrder,
  resources: HostResourceBudget,
  admission: SeatAdmission,
): AgentRooms {
  const waits = new RoomWaits(resources)
  function findRoom(code: string): Room {
    const room = rooms.get(code)
    if (!room) {
      throw new Error('대결방을 찾을 수 없습니다. 초대 코드를 확인하세요.')
    }
    return room
  }

  function authorizeAgent({roomCode, seatToken}: AgentAccess, refresh = true) {
    const room = findRoom(roomCode)
    const seat = room.seats.authorize(seatToken)
    if (!seat) {
      throw new Error(seatRequired)
    }
    const client = {room, seat}
    if (refresh) {
      attachAgent(client)
    }
    return client
  }

  function authorizeReplay({roomCode, seatToken, replayToken}: AgentReplayAccess) {
    if (seatToken !== undefined) {
      const {room, seat} = authorizeAgent({roomCode, seatToken})
      return {id: undefined, room, side: seat.side}
    }
    const room = findRoom(roomCode)
    const grant =
      replayToken === undefined ? null : room.replays.authorizeAnalysis(replayToken, Date.now())
    if (!grant) {
      throw new Error('유효한 자리 토큰 또는 다시보기 분석 토큰이 필요합니다.')
    }
    return {room, ...grant}
  }

  return {
    history: (access, limit) => {
      const {room, seat} = authorizeAgent(access)
      return room.history.slice(-limit).map((phase) => agentLog(recordedLog(phase, seat.side)))
    },
    join: (code, {handoffCode, playerKey}, caller) => {
      const admitted = admission.open(code, {
        agent: true,
        caller,
        key: playerKey ?? handoffCode,
        mode: playerKey === undefined && handoffCode !== undefined ? 'handoff' : 'player',
      })
      if (!('seat' in admitted)) {
        throw new Error(admissionErrors[admitted.kind].message)
      }
      const {room, seat} = admitted
      attachAgent({room, seat}, admitted.kind === 'joined' ? 'entry' : 'presence')
      return {
        access: {roomCode: code, seatToken: seat.token},
        links: roomLinks(room, seat),
        state: readAgent(room, seat),
      }
    },
    leave: (access) => {
      const {room, seat} = authorizeAgent(access, false)
      const now = Date.now()
      const wasConnected = seatConnected(room, seat.side, now)
      if (room.agents.delete(seat.token) && room.seats.canControl(seat)) {
        room.lastActiveAt = now
        if (wasConnected !== seatConnected(room, seat.side, now)) {
          broadcastPresence(room)
        }
      }
    },
    links: (access) => {
      const {room, seat} = authorizeAgent(access)
      return roomLinks(room, seat)
    },
    replay: (access, selection) => {
      const {room, side, id} = authorizeReplay(access)
      if (id !== undefined && selection.id !== undefined && selection.id !== id) {
        throw new Error('이 분석 토큰은 공유된 경기만 읽을 수 있습니다.')
      }
      const replay = room.replays.read(side, {...selection, id: id ?? selection.id})
      if (!replay) {
        throw new Error('완료된 대결 기록을 찾을 수 없습니다.')
      }
      return replay
    },
    replays: (access) => {
      const {room, id} = authorizeReplay(access)
      return room.replays.list().filter((match) => id === undefined || match.id === id)
    },
    state: (access) => {
      const client = authorizeAgent(access)
      return readAgent(client.room, client.seat)
    },
    submit: async (input, caller) => {
      const {room, seat} = authorizeAgent(input)
      const {status, value} = await placeOrder(room, seat, {...input, caller})
      return {
        ok: status === 200,
        state: readAgent(room, seat),
        ...(status === 200 ? {} : {error: value}),
      }
    },
    takeControl: (access) => {
      const {room, seat} = authorizeAgent(access, false)
      if (room.seats.canControl(seat)) {
        attachAgent({room, seat})
      } else {
        transferControl(room, seat, true)
      }
      return readAgent(room, seat)
    },
    wait: async (access, cursor, signal, caller) => {
      const {room, seat} = authorizeAgent(access)
      if (room.duel.phase !== 'ended') {
        await waits.wait(room.changes, {caller, cursor, side: seat.side, signal})
      }
      return readAgent(room, seat)
    },
  }
}

async function submitFromBrowser(
  room: Room,
  seat: RoomTicket,
  request: IncomingMessage,
  placeOrder: PlaceOrder,
): Promise<SubmissionResult> {
  const {base, source, revision} = await body(request)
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
    caller: request.socket.remoteAddress ?? '',
    revision,
    source,
  })
}

function resetMatch(room: Room, seat: RoomTicket, response: ServerResponse): void {
  if (seat.side !== 'wizard' || !room.seats.canControl(seat) || room.duel.phase !== 'ended') {
    json(response, 409, {message: '종료한 경기에서 방장만 새 판을 시작할 수 있습니다.'})
    return
  }
  Object.assign(room, {
    duel: createDuel(),
    handoffs: {},
    history: [],
    lastActiveAt: Date.now(),
    match: room.match + 1,
    orders: {},
    scripts: {},
    strategies: {},
  })
  room.revision += 1
  broadcast(room)
  json(response, 200, {ok: true})
}

interface RoomStreams {
  readonly players: RoomStreamLimits
  readonly spectators: RoomStreamLimits
}

interface RoomRequest {
  request: IncomingMessage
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
  const {request, response, streams, url} = connection
  switch (route) {
    case 'GET events':
      if (!streams.players.open(response, () => connect(response, room, seat))) {
        json(response, 429, {message: '플레이어 연결 한도에 도달했습니다.'})
      }
      return
    case 'GET seat':
      json(response, 200, {ok: true})
      return
    case 'GET links':
      json(response, 200, roomLinks(room, seat))
      return
    case 'POST control':
      transferControl(room, seat)
      json(response, 200, {ok: true})
      return
    case 'GET replays':
      json(response, 200, {replays: room.replays.list()})
      return
    case 'GET replay': {
      const match = url.searchParams.get('id')
      const replay = room.replays.read(seat.side, match === null ? {} : {id: Number(match)})
      if (replay) {
        json(response, 200, replay)
      } else {
        json(response, 404, {message: '완료된 대결 기록을 찾을 수 없습니다.'})
      }
      return
    }
    case 'POST replay-access': {
      const {id} = await body(request)
      const replayToken =
        typeof id === 'number' ? room.replays.issueAnalysis(id, seat.side, Date.now()) : null
      if (replayToken) {
        json(response, 201, {replayToken})
      } else {
        json(response, 404, {message: '공유할 대결 기록을 찾을 수 없습니다.'})
      }
      return
    }
    case 'POST handoff':
      if (!room.seats.canControl(seat)) {
        json(response, 403, {message: '조작을 이어받은 뒤 이어하기 링크를 만들 수 있습니다.'})
        return
      }
      if (room.duel.phase === 'ended') {
        json(response, 409, {message: '진행 중인 결투에서 이어하기 링크를 만들 수 있습니다.'})
        return
      }
      json(response, 201, {key: issueHandoff(room.handoffs, seat.side, Date.now())})
      return
    case 'POST submit': {
      const {status, value} = await submitFromBrowser(room, seat, request, connection.placeOrder)
      json(response, status, value)
      return
    }
    case 'POST reset':
      resetMatch(room, seat, response)
      return
    default:
      json(response, 405, {message: '이 대결방에서 지원하지 않는 요청입니다.'})
  }
}

async function roomAction(
  action: string | undefined,
  room: Room,
  connection: RoomRequest,
): Promise<void> {
  const {request, response, url} = connection
  const route = `${request.method} ${action}`
  switch (route) {
    case 'GET entry':
      json(response, 200, {full: room.seats.claimed('opponent'), watchPath: watchPath(room)})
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
        json(response, 403, {message: '이 대결방의 플레이어 연결이 필요합니다.'})
      }
    }
  }
}

function serveWatch(
  rooms: Rooms,
  key: string,
  action: string | undefined,
  {response, streams}: RoomRequest,
): void {
  const room = rooms.findByWatchKey(key)
  if (!room) {
    json(response, 404, {message: '관전할 대결방을 찾을 수 없습니다.'})
  } else if (action === 'events') {
    if (!streams.spectators.open(response, () => watch(response, room))) {
      json(response, 429, {message: '관전 연결 한도에 도달했습니다.'})
    }
  } else {
    json(response, 200, {ok: true})
  }
}

function needsHttps(path: string, request: IncomingMessage): boolean {
  return (
    !allowsRoomTransport(request.socket) &&
    (path === '/mcp' || path === '/agent.md' || roomRoute.test(path) || watchRoute.test(path))
  )
}

async function serveRoom(
  rooms: Rooms,
  admission: SeatAdmission,
  connection: RoomRequest,
  {code, action}: {code?: string; action?: string},
): Promise<boolean> {
  const {request, response} = connection
  if (action && !roomActions.has(action)) {
    return false
  }
  if (request.method === 'POST') {
    const issue = roomMutationIssue(request)
    if (issue !== null) {
      json(response, issue.status, {message: issue.message})
      return true
    }
  }
  try {
    if (request.method === 'POST' && code === undefined) {
      await createRoom(rooms, request, response)
      return true
    }
    if (
      request.method === 'POST' &&
      code !== undefined &&
      action !== undefined &&
      admissionActions.has(action)
    ) {
      await admitBrowser(admission, code, action, connection)
      return true
    }
    const room = code ? rooms.get(code) : undefined
    if (!room) {
      json(response, 404, {message: '대결방을 찾을 수 없습니다. 초대 코드를 확인하세요.'})
      return true
    }
    await roomAction(action, room, connection)
  } catch (error) {
    const message = error instanceof Error ? error.message : '대결방 요청을 처리할 수 없습니다.'
    if (response.headersSent) {
      response.destroy()
    } else {
      json(response, error instanceof ControlTransferLimit ? 429 : 400, {message})
    }
  }
  return true
}

export function createRoomHandler(workerEntry: URL, resources = new HostResourceBudget()) {
  const rooms = new Rooms()
  const placeOrder = createOrderPlacement(rooms, workerEntry)
  const admission = new SeatAdmission(rooms)
  const agents = agentRooms(rooms, placeOrder, resources, admission)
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
    const connection = {placeOrder, request, response, streams, url}
    const watching = watchRoute.exec(url.pathname)?.groups
    if (watching && request.method === 'GET') {
      serveWatch(rooms, watching.key, watching.action, connection)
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
    return route(request, response, url)
  }
}

export function roomPlugin(workerEntry: URL): Plugin {
  const handle = createRoomHandler(workerEntry)
  function install(server: ViteDevServer | PreviewServer): void {
    server.middlewares.use(async (request, response, next) => {
      let handled: boolean
      try {
        handled = await handle(request, response)
      } catch (error) {
        next(error)
        return
      }
      if (!handled) {
        next()
      }
    })
  }
  return {configurePreviewServer: install, configureServer: install, name: 'castline-rooms'}
}
