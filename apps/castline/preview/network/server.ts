/* eslint-disable no-magic-numbers -- Standard HTTP statuses and limits for accountless rooms. */
import {randomBytes} from 'node:crypto'
import {type IncomingMessage, type ServerResponse} from 'node:http'
import {type Plugin, type PreviewServer, type ViteDevServer} from 'vite'
import {prepare} from '../duel/prepare'
import {createDuel, resolvePhase} from '../duel/resolve-phase'
import {type Side} from '../duel/types'
import {execute} from '../tactics/execute'
import {skippedTactic, type TacticSubmission} from '../tactics/source'
import {tacticContext} from '../tactics/tactic-context'
import {serveGuide} from './agent-guide'
import {agentLog, agentState} from './agent-state'
import {claimHandoff, issueHandoff} from './handoff'
import {type AgentAccess, type AgentReplayAccess, type AgentRooms, serveMcp} from './mcp'
import {type RoomResponse, type RoomTicket} from './protocol'
import {recordedLog, ReplayArchive} from './replay'
import {RoomChanges} from './room-changes'
import {RoomSeats} from './room-seats'
import {broadcast, connect, type Room, roomLinks, snapshot, watch, watchPath} from './room-stream'

const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
const codeLength = 6
const maxRooms = 256
const lifetime = 12 * 60 * 60 * 1000
const maxBody = 12_000
const roomRoute = /^\/api\/rooms(?:\/(?<code>[A-Z2-9]{6})(?:\/(?<action>[^/]+))?)?$/u
const watchRoute = /^\/api\/watch\/(?<key>[A-Za-z0-9_-]{32})(?:\/(?<action>events))?$/u
const roomActions = new Set([
  'agent.md',
  'claim',
  'control',
  'entry',
  'events',
  'handoff',
  'join',
  'links',
  'replay',
  'replay-access',
  'replays',
  'reset',
  'resume',
  'seat',
  'submit',
])
const has = (room: Room, side: Side): boolean => Object.hasOwn(room.orders, side)

const makeCode = (): string =>
  Array.from(randomBytes(codeLength), (byte) => alphabet[byte % alphabet.length]).join('')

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

function authorize(request: IncomingMessage, url: URL, room: Room): RoomTicket | null {
  const token =
    request.headers.authorization?.replace(/^Bearer /u, '') ?? url.searchParams.get('session')
  return room.seats.authorize(token)
}

interface SubmissionResult {
  readonly status: number
  readonly value: RoomResponse & {readonly ok?: true}
}

function submit(
  room: Room,
  side: Side,
  {base, source}: TacticSubmission,
  revision: number,
): SubmissionResult {
  const {duel} = room
  if (revision !== room.revision) {
    return {
      status: 409,
      value: {message: '전투 단계가 바뀌었습니다. 현재 화면에서 다시 제출하세요.'},
    }
  }
  if (!room.seats.claimed('opponent') || has(room, side) || duel.phase === 'ended') {
    return {status: 409, value: {message: '현재 단계에서 주문을 제출할 수 없습니다.'}}
  }
  const chosen = execute(source, tacticContext(duel, side), duel.phase, base)
  if (!chosen.ok) {
    return {status: 422, value: {issue: chosen.issue}}
  }
  const ready = prepare(duel, side, chosen.orders)
  if (!ready.ok) {
    return {status: 422, value: {message: ready.message}}
  }
  room.orders[side] = chosen.orders
  const skip = base === undefined && !source.trim()
  room.scripts[side] = {
    source: source.trim() ? source : (base ?? ''),
    trace: skip ? skippedTactic : chosen.trace,
  }
  if (base !== undefined) {
    room.strategies[side] = base
  }
  if (has(room, 'wizard') && has(room, 'opponent')) {
    const result = resolvePhase(duel, room.orders.wizard ?? null, room.orders.opponent ?? null)
    if (!result.ok) {
      room.orders = {}
      room.scripts = {}
      broadcast(room)
      return {status: 409, value: {message: result.message}}
    }
    room.duel = result.duel
    room.history.push({
      packet: {after: result.duel, before: duel, events: result.events},
      scripts: room.scripts,
    })
    if (result.duel.phase === 'ended') {
      room.replays.save(room.match, room.history)
    }
    room.revision += 1
    room.orders = {}
    room.scripts = {}
  }
  broadcast(room)
  return {status: 200, value: {ok: true}}
}

function createRoom(rooms: Map<string, Room>, response: ServerResponse): void {
  const now = Date.now()
  for (const [code, room] of rooms) {
    if (now - room.created > lifetime && !room.peers.wizard.size && !room.peers.opponent.size) {
      rooms.delete(code)
    }
  }
  if (rooms.size >= maxRooms) {
    json(response, 503, {message: '열 수 있는 대결방 수를 초과했습니다.'})
    return
  }
  let code = makeCode()
  while (rooms.has(code)) {
    code = makeCode()
  }
  const room: Room = {
    agents: new Set(),
    changes: new RoomChanges(),
    code,
    created: now,
    duel: createDuel(),
    handoffs: {},
    history: [],
    match: 1,
    orders: {},
    peers: {opponent: new Map(), wizard: new Map()},
    replays: new ReplayArchive(),
    revision: 0,
    scripts: {},
    seats: new RoomSeats(code),
    strategies: {},
    watchers: new Set(),
    watchKey: randomBytes(24).toString('base64url'),
  }
  rooms.set(code, room)
  json(response, 201, room.seats.join('wizard'))
}

function guest(room: Room, response: ServerResponse): void {
  const seat = room.seats.join('opponent')
  if (!seat) {
    json(response, 409, {message: '이 대결방에는 이미 두 명이 있습니다.'})
    return
  }
  json(response, 201, seat)
  broadcast(room)
}

function resumeTicket(room: Room, key: unknown): RoomTicket | null {
  const side = typeof key === 'string' ? claimHandoff(room.handoffs, key, Date.now()) : undefined
  return side === undefined || !room.seats.claimed(side) || room.duel.phase === 'ended'
    ? null
    : room.seats.handoff(side)
}

async function resume(
  room: Room,
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  const {key} = await body(request)
  const recovered = resumeTicket(room, key)
  if (!recovered) {
    json(response, 410, {
      message: '이어하기 링크가 만료됐거나 이미 사용됐습니다. 새 링크를 받으세요.',
    })
    return
  }
  json(response, 200, recovered)
  broadcast(room)
}

const readAgent = (room: Room, seat: RoomTicket) =>
  agentState(snapshot(room, seat), room.changes.cursor)

function attachAgent({room, seat}: {room: Room; seat: RoomTicket}): void {
  if (!room.agents.has(seat.token)) {
    room.agents.add(seat.token)
    broadcast(room)
  }
}

function agentRooms(rooms: ReadonlyMap<string, Room>): AgentRooms {
  function findRoom(code: string): Room {
    const room = rooms.get(code)
    if (!room) {
      throw new Error('대결방을 찾을 수 없습니다. 초대 코드를 확인하세요.')
    }
    return room
  }

  function authorizeAgent({roomCode, seatToken}: AgentAccess) {
    const room = findRoom(roomCode)
    const seat = room.seats.authorize(seatToken)
    if (!seat) {
      throw new Error('이 대결방의 자리 토큰이 필요합니다.')
    }
    return {room, seat}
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
    join: (code, {handoffCode, playerKey}) => {
      const room = findRoom(code)
      if (handoffCode === undefined && playerKey === undefined && room.seats.claimed('opponent')) {
        throw new Error('이 대결방에는 이미 두 명이 있습니다.')
      }
      const seat =
        playerKey === undefined
          ? handoffCode === undefined
            ? room.seats.join('opponent')
            : resumeTicket(room, handoffCode)
          : room.seats.recover(playerKey)
      if (!seat) {
        throw new Error(
          playerKey === undefined
            ? '이어하기 코드가 만료됐거나 이미 사용됐습니다.'
            : '이 대결방의 참전 링크를 확인하세요.',
        )
      }
      attachAgent({room, seat})
      return {
        access: {roomCode: code, seatToken: seat.token},
        links: roomLinks(room, seat),
        state: readAgent(room, seat),
      }
    },
    leave: (access) => {
      const {room, seat} = authorizeAgent(access)
      if (room.agents.delete(seat.token)) {
        broadcast(room)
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
      attachAgent(client)
      return readAgent(client.room, client.seat)
    },
    submit: (input) => {
      const {room, seat} = authorizeAgent(input)
      const {status, value} = placeOrder(room, seat, input, input.revision)
      return {
        ok: status === 200,
        state: readAgent(room, seat),
        ...(status === 200 ? {} : {error: value}),
      }
    },
    takeControl: (access) => {
      const {room, seat} = authorizeAgent(access)
      attachAgent({room, seat})
      transferControl(room, seat)
      return readAgent(room, seat)
    },
    wait: async (access, cursor, signal) => {
      const {room, seat} = authorizeAgent(access)
      if (room.duel.phase !== 'ended') {
        await room.changes.waitAfter(cursor, signal)
      }
      return readAgent(room, seat)
    },
  }
}

function transferControl(room: Room, seat: RoomTicket): void {
  if (room.seats.takeControl(seat)) {
    broadcast(room)
  }
}

function placeOrder(
  room: Room,
  seat: RoomTicket,
  order: TacticSubmission,
  revision: number,
): SubmissionResult {
  if (!room.seats.canControl(seat)) {
    return {
      status: 403,
      value: {message: '이 연결은 보기 전용입니다. 조작을 이어받은 뒤 주문하세요.'},
    }
  }
  return submit(room, seat.side, order, revision)
}

async function submitFromBrowser(
  room: Room,
  seat: RoomTicket,
  request: IncomingMessage,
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
  return placeOrder(room, seat, {base, source}, revision)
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
    match: room.match + 1,
    orders: {},
    scripts: {},
    strategies: {},
  })
  room.revision += 1
  broadcast(room)
  json(response, 200, {ok: true})
}

interface RoomRequest {
  request: IncomingMessage
  response: ServerResponse
  url: URL
}

async function seatAction(
  route: string,
  room: Room,
  seat: RoomTicket,
  connection: RoomRequest,
): Promise<void> {
  const {request, response, url} = connection
  switch (route) {
    case 'GET events':
      connect(response, room, seat)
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
      const {status, value} = await submitFromBrowser(room, seat, request)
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
    case 'POST join':
      guest(room, response)
      return
    case 'POST claim': {
      const {key} = await body(request)
      const seat = typeof key === 'string' ? room.seats.recover(key) : null
      if (seat) {
        json(response, 200, seat)
        broadcast(room)
      } else {
        json(response, 403, {message: '이 대결방의 참전 링크를 확인하세요.'})
      }
      return
    }
    case 'GET entry':
      json(response, 200, {full: room.seats.claimed('opponent'), watchPath: watchPath(room)})
      return
    case 'POST resume':
      await resume(room, request, response)
      return
    case 'GET agent.md':
      serveGuide(request, response, room.code)
      return
    default: {
      const seat = authorize(request, url, room)
      if (seat) {
        await seatAction(route, room, seat, connection)
      } else {
        json(response, 403, {message: '이 대결방의 플레이어 연결이 필요합니다.'})
      }
    }
  }
}

function serveWatch(
  rooms: ReadonlyMap<string, Room>,
  key: string,
  action: string | undefined,
  response: ServerResponse,
): void {
  const room = [...rooms.values()].find((entry) => entry.watchKey === key)
  if (!room) {
    json(response, 404, {message: '관전할 대결방을 찾을 수 없습니다.'})
  } else if (action === 'events') {
    watch(response, room)
  } else {
    json(response, 200, {ok: true})
  }
}

export function createRoomHandler() {
  const rooms = new Map<string, Room>()
  const agents = agentRooms(rooms)
  return async (request: IncomingMessage, response: ServerResponse): Promise<boolean> => {
    const url = new URL(request.url ?? '/', 'http://room.invalid')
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
    const watching = watchRoute.exec(url.pathname)?.groups
    if (watching && request.method === 'GET') {
      serveWatch(rooms, watching.key, watching.action, response)
      return true
    }
    const match = roomRoute.exec(url.pathname)
    if (!match) {
      return false
    }
    const {code, action} = match.groups ?? {}
    if (action && !roomActions.has(action)) {
      return false
    }
    try {
      if (request.method === 'POST' && code === undefined) {
        createRoom(rooms, response)
        return true
      }
      const room = code ? rooms.get(code) : undefined
      if (!room) {
        json(response, 404, {message: '대결방을 찾을 수 없습니다. 초대 코드를 확인하세요.'})
        return true
      }
      await roomAction(action, room, {request, response, url})
    } catch (error) {
      const message = error instanceof Error ? error.message : '대결방 요청을 처리할 수 없습니다.'
      if (response.headersSent) {
        response.destroy()
      } else {
        json(response, 400, {message})
      }
    }
    return true
  }
}

export function roomPlugin(): Plugin {
  const handle = createRoomHandler()
  function install(server: ViteDevServer | PreviewServer): void {
    server.middlewares.use(async (request, response, next) => {
      if (!(await handle(request, response))) {
        next()
      }
    })
  }
  return {configurePreviewServer: install, configureServer: install, name: 'castline-rooms'}
}
