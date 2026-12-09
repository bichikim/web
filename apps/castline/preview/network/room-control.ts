import {type Side} from '../duel/types'
import {AGENT_IDLE_MS} from './agent-presence'
import {claimHandoff} from './handoff'
import {type RoomTicket} from './protocol'
import {broadcastControl, seatConnected} from './room-stream'
import {type Room} from './types'

export class ControlTransferLimit extends Error {
  constructor() {
    super('조작권을 너무 자주 옮겼습니다. 잠시 뒤 다시 시도하세요.')
  }
}

function reserveTransfer(room: Room, side: Side, now: number): void {
  if (!room.seats.reserveTransfer(side, now)) {
    throw new ControlTransferLimit()
  }
}

function changeController(
  room: Room,
  {agent, now, side}: {agent: boolean; now: number; side: Side},
  assign: () => RoomTicket,
): RoomTicket {
  const previous = room.seats.controller(side)
  const wasConnected = seatConnected(room, side, now)
  const seat = assign()
  if (agent) {
    room.agents.set(seat.token, now + AGENT_IDLE_MS)
  }
  room.lastActiveAt = now
  broadcastControl(room, seat, {now, previous, wasConnected})
  return seat
}

export function resumeTicket(
  room: Room,
  key: unknown,
  now: number,
  agent = false,
): RoomTicket | null {
  if (typeof key !== 'string' || room.duel.phase === 'ended') {
    return null
  }
  const side = claimHandoff(room.handoffs, key, now, (side) => reserveTransfer(room, side, now))
  return side === undefined
    ? null
    : changeController(room, {agent, now, side}, () => room.seats.handoff(side))
}

export function transferControl(room: Room, seat: RoomTicket, agent = false): void {
  if (room.seats.canControl(seat)) {
    return
  }
  const {side} = seat
  const now = room.readTime()
  reserveTransfer(room, side, now)
  changeController(room, {agent, now, side}, () => {
    room.seats.takeControl(seat)
    return seat
  })
}
