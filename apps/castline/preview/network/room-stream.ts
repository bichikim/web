import {type ServerResponse} from 'node:http'
import {type Side, SIDES} from '../duel/types'
import {hasActiveAgent} from './agent-presence'
import {type RoomLinks, type RoomSnapshot, type RoomTicket} from './protocol'
import {recordedLog, type RecordedPhase} from './replay'
import {openRoomStream} from './room-sse'
import {type Room} from './types'
import {publicDuel, publicPacket} from './visibility'

const MAX_STREAMS_PER_TOKEN = 2
const MAX_SEAT_STREAMS_PER_ROOM = 16
const MAX_WATCH_STREAMS_PER_ROOM = 16

export function watchPath(room: Room): string {
  return `/?watch=${room.watchKey}`
}

function playerPath(room: Room, key: string): string {
  return `/?room=${room.code}#player=${key}`
}

export function roomLinks(room: Room, seat: RoomTicket): RoomLinks {
  const invitation = seat.side === 'wizard' ? room.seats.invitationKey() : undefined
  return {
    ...(invitation === undefined ? {} : {invitationPath: playerPath(room, invitation)}),
    playerPath: playerPath(room, room.seats.recoveryKey(seat)),
    watchPath: watchPath(room),
  }
}

export function seatConnected(room: Room, side: Side, now: number): boolean {
  const token = room.seats.controller(side)
  return (
    token !== undefined &&
    (hasActiveAgent(room, token, now) || [...room.peers[side].values()].includes(token))
  )
}

export function snapshot(
  room: Room,
  seat?: RoomTicket,
  history: readonly RecordedPhase[] = room.history,
): RoomSnapshot {
  const now = Date.now()
  const side = seat?.side
  const joined = room.seats.claimed('opponent')
  const latest = room.history.at(-1)
  return {
    ...(side === undefined ? {} : {base: room.strategies[side]}),
    canControl: seat !== undefined && room.seats.canControl(seat),
    code: seat === undefined ? '' : room.code,
    connected: {
      opponent: seatConnected(room, 'opponent', now),
      wizard: seatConnected(room, 'wizard', now),
    },
    duel: publicDuel(room.duel, side),
    hasReplay: seat !== undefined && room.replays.available,
    history: history.map((phase) => recordedLog(phase, side)),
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

interface ControlAudience {
  readonly side: Side
  readonly previous: string | undefined
  readonly current: string
}

export function broadcast(room: Room, audience?: ControlAudience): void {
  room.changes.publish()
  const now = Date.now()
  for (const token of room.agents.keys()) {
    if (!hasActiveAgent(room, token, now)) {
      room.agents.delete(token)
    }
  }
  for (const side of SIDES) {
    const messages = new Map<boolean, string>()
    for (const [peer, token] of room.peers[side]) {
      const seat = room.seats.authorize(token)
      if (!seat) {
        room.peers[side].delete(peer)
        peer.close()
      } else if (
        !audience ||
        (audience.side === side && (audience.previous === token || audience.current === token))
      ) {
        const canControl = room.seats.canControl(seat)
        const message = messages.get(canControl) ?? streamPayload(room, seat)
        messages.set(canControl, message)
        peer.send(message)
      }
    }
  }
  if (!audience && room.watchers.size > 0) {
    const message = streamPayload(room)
    for (const viewer of room.watchers) {
      viewer.send(message)
    }
  }
}

export function closeSeatSession(room: Room, side: Side, token: string): void {
  room.agents.delete(token)
  const peers = room.peers[side]
  for (const [peer, session] of peers) {
    if (session === token) {
      peers.delete(peer)
      peer.close()
    }
  }
}

export function broadcastControl(
  room: Room,
  seat: RoomTicket,
  change: {now: number; previous: string | undefined; wasConnected: boolean},
): void {
  const {side, token} = seat
  const {now, previous, wasConnected} = change
  broadcast(
    room,
    wasConnected === seatConnected(room, side, now) ? {current: token, previous, side} : undefined,
  )
}

export function connect(response: ServerResponse, room: Room, seat: RoomTicket): boolean {
  const peers = room.peers[seat.side]
  const seatStreams = room.peers.wizard.size + room.peers.opponent.size
  const tokenStreams = [...peers.values()].filter((token) => token === seat.token).length
  if (seatStreams >= MAX_SEAT_STREAMS_PER_ROOM || tokenStreams >= MAX_STREAMS_PER_TOKEN) {
    return false
  }

  const wasConnected = seatConnected(room, seat.side, Date.now())
  const stream = openRoomStream(response)
  peers.set(stream, seat.token)
  room.lastActiveAt = Date.now()
  response.once('close', () => {
    const now = Date.now()
    const wasConnected = seatConnected(room, seat.side, now)
    if (peers.delete(stream)) {
      room.lastActiveAt = now
      if (wasConnected !== seatConnected(room, seat.side, now)) {
        broadcast(room)
      }
    }
  })

  if (wasConnected === seatConnected(room, seat.side, Date.now())) {
    stream.send(streamPayload(room, seat))
  } else {
    broadcast(room)
  }
  return true
}

export function watch(response: ServerResponse, room: Room): boolean {
  if (room.watchers.size >= MAX_WATCH_STREAMS_PER_ROOM) {
    return false
  }
  const stream = openRoomStream(response)
  room.watchers.add(stream)
  response.once('close', () => room.watchers.delete(stream))
  stream.send(streamPayload(room))
  return true
}
