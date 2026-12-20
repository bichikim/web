import {AGENT_IDLE_MS} from './agent-presence'
import {agentLog, agentState} from './agent-state'
import {type HostResourceBudget} from './host-resource-budget'
import {type AgentAccess, type AgentReplayAccess, type AgentRooms} from './mcp'
import {type RoomTicket} from './protocol'
import {recordedLog} from './replay'
import {replayReadLimited} from './replay-responses'
import {transferControl} from './room-control'
import {type PlaceOrder} from './room-orders'
import {type RoomStore} from './room-store'
import {broadcast, broadcastPresence, roomLinks, seatConnected, snapshot} from './room-stream'
import {LIMIT_REACHED, RoomWaits} from './room-waits'
import {type Rooms} from './rooms'
import {admissionErrors, roomUnavailable, type SeatAdmission} from './seat-admission'
import {type Room} from './types'

const HTTP_OK = 200
const seatRequired = '이 대결방의 자리 토큰이 필요합니다.'

function attachAgent(
  {room, seat}: {room: Room; seat: RoomTicket},
  announcement: 'entry' | 'presence' = 'presence',
): void {
  const now = room.readTime()
  const wasConnected = seatConnected(room, seat.side, now)
  room.agents.set(seat.token, now + AGENT_IDLE_MS)
  if (room.seats.canControl(seat)) {
    room.lastActiveAt = now
    if (announcement === 'entry') {
      broadcast(room, now)
    } else if (!wasConnected) {
      broadcastPresence(room, now)
    }
  }
}

function requireRoom(room: Room | undefined): Room {
  if (room === undefined) {
    throw new Error(roomUnavailable)
  }
  return room
}

function authorizeAgent(room: Room | undefined, token: string) {
  const current = requireRoom(room)
  const seat = current.seats.authorize(token)
  if (seat === null) {
    throw new Error(seatRequired)
  }
  return {room: current, seat}
}

function connectAgent(room: Room | undefined, token: string) {
  const client = authorizeAgent(room, token)
  attachAgent(client)
  return client
}

function authorizeReplay(room: Room | undefined, {seatToken, replayToken}: AgentReplayAccess) {
  if (seatToken !== undefined) {
    const client = connectAgent(room, seatToken)
    return {id: undefined, room: client.room, side: client.seat.side}
  }
  const current = requireRoom(room)
  const grant =
    replayToken === undefined
      ? null
      : current.replays.authorizeAnalysis(replayToken, current.readTime())
  if (grant === null) {
    throw new Error('유효한 자리 토큰 또는 다시보기 분석 토큰이 필요합니다.')
  }
  return {room: current, ...grant}
}

export function agentRooms(
  source: Pick<Rooms, 'get'> | RoomStore,
  placeOrder: PlaceOrder,
  resources: HostResourceBudget,
  admission: SeatAdmission,
): AgentRooms {
  const waits = new RoomWaits(resources)

  function accessRoom<Result>(
    code: string,
    action: (room: Room | undefined) => Result | Promise<Result>,
  ) {
    return 'access' in source ? source.access({code}, 'write', action) : action(source.get(code))
  }

  function readAgent(room: Room, seat: RoomTicket) {
    if (!('access' in source) && source.get(room.code) !== room) {
      throw new Error(roomUnavailable)
    }
    authorizeAgent(room, seat.token)
    return agentState(snapshot(room, seat, room.history.slice(-1)), room.changes.cursor)
  }

  function state({roomCode, seatToken}: AgentAccess) {
    return accessRoom(roomCode, (room) => {
      const client = connectAgent(room, seatToken)
      return readAgent(client.room, client.seat)
    })
  }

  const wait: AgentRooms['wait'] = async (credentials, cursor, signal, caller) => {
    const {roomCode, seatToken} = credentials
    if (!('access' in source)) {
      const {room, seat} = connectAgent(source.get(roomCode), seatToken)
      if (room.duel.phase !== 'ended') {
        await waits.wait(room.changes, {caller, cursor, side: seat.side, signal})
      }
      return readAgent(room, seat)
    }

    const initial = await state(credentials)
    if (initial.cursor !== cursor || initial.phase === 'ended' || signal.aborted) {
      return initial
    }
    await waits.withSeat(roomCode, {caller, side: initial.side}, async () => {
      const release = await source.reserveWait({caller, code: roomCode, side: initial.side})
      if (release === null) {
        throw new Error(LIMIT_REACHED)
      }
      try {
        await source.observe(roomCode, signal, (room) => {
          return room?.changes.cursor === cursor && room.seats.authorize(seatToken) !== null
        })
      } finally {
        await release()
      }
    })
    return state(credentials)
  }

  return {
    history: ({roomCode, seatToken}, limit) =>
      accessRoom(roomCode, (current) => {
        const {room, seat} = connectAgent(current, seatToken)
        return room.history.slice(-limit).map((phase) => agentLog(recordedLog(phase, seat.side)))
      }),
    join: (code, {handoffCode, playerKey}, caller) =>
      accessRoom(code, (current) => {
        const admitted = admission.open(current, {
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
      }),
    leave: ({roomCode, seatToken}) =>
      accessRoom(roomCode, (current) => {
        const {room, seat} = authorizeAgent(current, seatToken)
        const now = room.readTime()
        const wasConnected = seatConnected(room, seat.side, now)
        if (room.agents.delete(seat.token) && room.seats.canControl(seat)) {
          room.lastActiveAt = now
          if (wasConnected !== seatConnected(room, seat.side, now)) {
            broadcastPresence(room, now)
          }
        }
      }),
    links: ({roomCode, seatToken}) =>
      accessRoom(roomCode, (current) => {
        const {room, seat} = connectAgent(current, seatToken)
        return roomLinks(room, seat)
      }),
    replay: (access, selection, caller) =>
      accessRoom(access.roomCode, (current) => {
        const {room, side, id} = authorizeReplay(current, access)
        if (id !== undefined && selection.id !== undefined && selection.id !== id) {
          throw new Error('이 분석 토큰은 공유된 경기만 읽을 수 있습니다.')
        }
        if (!resources.admitReplayRead(caller, performance.now())) {
          throw new Error(replayReadLimited)
        }
        const replay = room.replays.read(side, {...selection, id: id ?? selection.id})
        if (replay === null) {
          throw new Error('완료된 대결 기록을 찾을 수 없습니다.')
        }
        return replay
      }),
    replays: (access) =>
      accessRoom(access.roomCode, (current) => {
        const {room, id} = authorizeReplay(current, access)
        return room.replays.list().filter((match) => id === undefined || match.id === id)
      }),
    state,
    submit: async (input, caller) =>
      accessRoom(input.roomCode, async (current) => {
        const {room, seat} = connectAgent(current, input.seatToken)
        const {status, value} = await placeOrder(room, seat, {...input, caller})
        return {
          ok: status === HTTP_OK,
          state: readAgent(room, seat),
          ...(status === HTTP_OK ? {} : {error: value}),
        }
      }),
    takeControl: ({roomCode, seatToken}) =>
      accessRoom(roomCode, (current) => {
        const {room, seat} = authorizeAgent(current, seatToken)
        if (room.seats.canControl(seat)) {
          attachAgent({room, seat})
        } else {
          transferControl(room, seat, true)
        }
        return readAgent(room, seat)
      }),
    wait,
  }
}
