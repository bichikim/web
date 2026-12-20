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
const PRESENCE_WINDOW_MS = 1_000

interface PresencePublication {
  sent: RoomSnapshot['connected']
  window?: AbortSignal
  scheduled: boolean
}

const presencePublications = new WeakMap<Room, PresencePublication>()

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
    (hasActiveAgent(room, token, now) ||
      [...room.peers[side].values()].includes(token) ||
      [...room.leases.values()].some((lease) => lease.token === token && lease.expires > now))
  )
}

export function connectedSeats(room: Room, now: number): RoomSnapshot['connected'] {
  return {
    opponent: seatConnected(room, 'opponent', now),
    wizard: seatConnected(room, 'wizard', now),
  }
}

function presencePublication(room: Room): PresencePublication {
  const existing = presencePublications.get(room)
  if (existing) {
    return existing
  }
  const publication = {scheduled: false, sent: {opponent: false, wizard: false}}
  presencePublications.set(room, publication)
  return publication
}

export function broadcastPresence(room: Room, now = room.readTime()): boolean {
  const publication = presencePublication(room)
  const connected = connectedSeats(room, now)
  if (SIDES.every((side) => publication.sent[side] === connected[side])) {
    return false
  }
  const {window} = publication
  if (window === undefined || window.aborted) {
    publication.window = AbortSignal.timeout(PRESENCE_WINDOW_MS)
    broadcast(room, now)
    return true
  }
  if (!publication.scheduled) {
    publication.scheduled = true
    window.addEventListener(
      'abort',
      () => {
        publication.scheduled = false
        broadcastPresence(room)
      },
      {once: true},
    )
  }
  return false
}

export function snapshot(
  room: Room,
  seat?: RoomTicket,
  history: readonly RecordedPhase[] = room.history,
  connected = connectedSeats(room, room.readTime()),
): RoomSnapshot {
  const side = seat?.side
  const joined = room.seats.claimed('opponent')
  const latest = room.history.at(-1)
  return {
    ...(side === undefined ? {} : {base: room.strategies[side]}),
    canControl: seat !== undefined && room.seats.canControl(seat),
    code: seat === undefined ? '' : room.code,
    connected,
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

export const streamPayload = (
  room: Room,
  seat?: RoomTicket,
  connected = presencePublication(room).sent,
): string => `data: ${JSON.stringify(snapshot(room, seat, room.history, connected))}\n\n`

interface ControlAudience {
  readonly side: Side
  readonly previous: string | undefined
  readonly current: string
}

export function broadcast(room: Room, now = room.readTime(), audience?: ControlAudience): void {
  room.changes.publish()
  if (!audience) {
    presencePublication(room).sent = connectedSeats(room, now)
  }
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
    now,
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

  const now = room.readTime()
  const wasConnected = seatConnected(room, seat.side, now)
  const stream = openRoomStream(response)
  peers.set(stream, seat.token)
  room.lastActiveAt = now
  response.once('close', () => {
    const closedAt = room.readTime()
    const wasConnected = seatConnected(room, seat.side, closedAt)
    if (peers.delete(stream)) {
      room.lastActiveAt = closedAt
      if (wasConnected !== seatConnected(room, seat.side, closedAt)) {
        broadcastPresence(room, closedAt)
      }
    }
  })

  const changed = wasConnected !== seatConnected(room, seat.side, now)
  if (!changed || !broadcastPresence(room, now)) {
    stream.send(streamPayload(room, seat))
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
