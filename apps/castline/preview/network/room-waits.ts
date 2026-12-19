import {type Side} from '../duel/types'
import {HostResourceBudget} from './host-resource-budget'
import {type RoomChanges} from './room-changes'

const MAX_ROOM_WAITS = 2
export const MAX_CALLER_WAITS = 8
export const MAX_TOTAL_WAITS = 64
export const LIMIT_REACHED =
  '동시에 기다리는 요청이 너무 많습니다. 진행 중인 대기가 끝난 뒤 다시 시도하세요.'

interface WaitRequest {
  readonly caller: string
  readonly cursor: number
  readonly side: Side
  readonly signal: AbortSignal
}

export class RoomWaits {
  private readonly callers = new Map<string, number>()
  private readonly rooms = new Map<RoomChanges | string, Set<Side>>()
  private readonly resources: HostResourceBudget
  private pending = 0

  constructor(resources = new HostResourceBudget()) {
    this.resources = resources
  }

  async wait(changes: RoomChanges, {cursor, signal, ...seat}: WaitRequest): Promise<void> {
    if (cursor !== changes.cursor || signal.aborted) {
      return
    }
    await this.withSeat(changes, seat, () => changes.waitAfter(cursor, signal))
  }

  async withSeat(
    room: RoomChanges | string,
    {caller, side}: Pick<WaitRequest, 'caller' | 'side'>,
    observe: () => Promise<unknown>,
  ): Promise<void> {
    const seats = this.rooms.get(room) ?? new Set<Side>()
    const callerWaits = this.callers.get(caller) ?? 0
    if (
      seats.has(side) ||
      seats.size >= MAX_ROOM_WAITS ||
      callerWaits >= MAX_CALLER_WAITS ||
      this.pending >= MAX_TOTAL_WAITS
    ) {
      throw new Error(LIMIT_REACHED)
    }
    const releaseResource = this.resources.reserve(caller, 'connection')
    if (releaseResource === null) {
      throw new Error(LIMIT_REACHED)
    }
    seats.add(side)
    this.rooms.set(room, seats)
    this.pending += 1
    this.callers.set(caller, callerWaits + 1)
    try {
      await observe()
    } finally {
      this.pending -= 1
      releaseResource()
      const remaining = (this.callers.get(caller) ?? 1) - 1
      if (remaining === 0) {
        this.callers.delete(caller)
      } else {
        this.callers.set(caller, remaining)
      }
      seats.delete(side)
      if (seats.size === 0) {
        this.rooms.delete(room)
      }
    }
  }
}
