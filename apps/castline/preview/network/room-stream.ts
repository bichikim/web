import {type ServerResponse} from 'node:http'
import {type Duel, type Order, type Side, SIDES} from '../duel/types'
import {type Handoffs} from './handoff'
import {type RoomLinks, type RoomSnapshot, type RoomTicket} from './protocol'
import {type PrivateLogs, recordedLog, type RecordedPhase, type ReplayArchive} from './replay'
import {type RoomChanges} from './room-changes'
import {type RoomSeats} from './room-seats'
import {publicDuel, publicPacket} from './visibility'

export interface Room {
  agents: Set<string>
  changes: RoomChanges
  code: string
  created: number
  revision: number
  seats: RoomSeats
  watchKey: string
  watchers: Set<ServerResponse>
  handoffs: Handoffs
  strategies: Partial<Record<Side, string>>
  peers: Record<Side, Map<ServerResponse, string>>
  orders: Partial<Record<Side, readonly Order[]>>
  scripts: PrivateLogs
  duel: Duel
  history: RecordedPhase[]
  match: number
  replays: ReplayArchive
}

const httpOk = 200

export function watchPath(room: Room): string {
  return `/?watch=${room.watchKey}`
}

function playerPath(room: Room, side: Side): string {
  return `/?room=${room.code}#player=${room.seats.playerKey(side)}`
}

export function roomLinks(room: Room, seat: RoomTicket): RoomLinks {
  return {
    ...(seat.side === 'wizard' && !room.seats.claimed('opponent')
      ? {invitationPath: playerPath(room, 'opponent')}
      : {}),
    playerPath: playerPath(room, seat.side),
    watchPath: watchPath(room),
  }
}

function connected(room: Room, side: Side): boolean {
  const token = room.seats.controller(side)
  return (
    token !== undefined &&
    (room.agents.has(token) || [...room.peers[side].values()].includes(token))
  )
}

export function snapshot(room: Room, seat?: RoomTicket): RoomSnapshot {
  const side = seat?.side
  const joined = room.seats.claimed('opponent')
  const latest = room.history.at(-1)
  return {
    ...(side === undefined ? {} : {base: room.strategies[side]}),
    canControl: seat !== undefined && room.seats.canControl(seat),
    code: seat === undefined ? '' : room.code,
    connected: {
      opponent: connected(room, 'opponent'),
      wizard: connected(room, 'wizard'),
    },
    duel: publicDuel(room.duel, side),
    hasReplay: seat !== undefined && room.replays.available,
    history: room.history.map((phase) => recordedLog(phase, side)),
    joined,
    last: latest ? publicPacket(latest.packet, side) : null,
    match: room.match,
    ready: joined,
    revision: room.revision,
    side: side ?? 'wizard',
    submitted: {
      opponent: Object.hasOwn(room.orders, 'opponent'),
      wizard: Object.hasOwn(room.orders, 'wizard'),
    },
  }
}

const streamPayload = (room: Room, seat?: RoomTicket): string =>
  `data: ${JSON.stringify(snapshot(room, seat))}\n\n`

export function broadcast(room: Room): void {
  room.changes.publish()
  for (const side of SIDES) {
    for (const [peer, token] of room.peers[side]) {
      peer.write(streamPayload(room, room.seats.authorize(token) ?? undefined))
    }
  }
  if (room.watchers.size > 0) {
    const message = streamPayload(room)
    for (const viewer of room.watchers) {
      viewer.write(message)
    }
  }
}

function openStream(response: ServerResponse): void {
  response.writeHead(httpOk, {
    'cache-control': 'no-store, no-transform',
    'content-type': 'text/event-stream; charset=utf-8',
    'x-accel-buffering': 'no',
  })
  response.flushHeaders()
}

export function connect(response: ServerResponse, room: Room, seat: RoomTicket): void {
  openStream(response)
  const peers = room.peers[seat.side]
  peers.set(response, seat.token)
  response.on('close', () => {
    peers.delete(response)
    broadcast(room)
  })
  broadcast(room)
}

export function watch(response: ServerResponse, room: Room): void {
  openStream(response)
  room.watchers.add(response)
  response.on('close', () => room.watchers.delete(response))
  response.write(streamPayload(room))
}
