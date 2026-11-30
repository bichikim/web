import {type ServerResponse} from 'node:http'
import {type Side, SIDES} from '../duel/types'
import {type RoomLinks, type RoomSnapshot, type RoomTicket} from './protocol'
import {recordedLog} from './replay'
import {type Room, type RoomStream} from './types'
import {publicDuel, publicPacket} from './visibility'

const httpOk = 200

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
      peer.send(streamPayload(room, room.seats.authorize(token) ?? undefined))
    }
  }
  if (room.watchers.size > 0) {
    const message = streamPayload(room)
    for (const viewer of room.watchers) {
      viewer.send(message)
    }
  }
}

function openStream(response: ServerResponse): RoomStream {
  response.writeHead(httpOk, {
    'cache-control': 'no-store, no-transform',
    'content-type': 'text/event-stream; charset=utf-8',
    'x-accel-buffering': 'no',
  })
  response.flushHeaders()
  return {
    close: () => {
      response.end()
    },
    send: (message) => {
      response.write(message)
    },
  }
}

export function connect(response: ServerResponse, room: Room, seat: RoomTicket): void {
  const stream = openStream(response)
  const peers = room.peers[seat.side]
  peers.set(stream, seat.token)
  response.once('close', () => {
    peers.delete(stream)
    broadcast(room)
  })
  broadcast(room)
}

export function watch(response: ServerResponse, room: Room): void {
  const stream = openStream(response)
  room.watchers.add(stream)
  response.once('close', () => room.watchers.delete(stream))
  stream.send(streamPayload(room))
}
