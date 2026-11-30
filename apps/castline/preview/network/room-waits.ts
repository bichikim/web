import {type Side} from '../duel/types'
import {type RoomChanges} from './room-changes'

const MAX_ROOM_WAITS = 2
const MAX_TOTAL_WAITS = 64

export class RoomWaits {
  private readonly rooms = new Map<RoomChanges, Set<Side>>()
  private pending = 0

  async wait(changes: RoomChanges, side: Side, cursor: number, signal: AbortSignal): Promise<void> {
    if (cursor !== changes.cursor || signal.aborted) {
      return
    }
    const seats = this.rooms.get(changes) ?? new Set<Side>()
    if (seats.has(side) || seats.size >= MAX_ROOM_WAITS || this.pending >= MAX_TOTAL_WAITS) {
      throw new Error(
        '동시에 기다리는 요청이 너무 많습니다. 진행 중인 대기가 끝난 뒤 다시 시도하세요.',
      )
    }
    seats.add(side)
    this.rooms.set(changes, seats)
    this.pending += 1
    try {
      await changes.waitAfter(cursor, signal)
    } finally {
      this.pending -= 1
      seats.delete(side)
      if (seats.size === 0) {
        this.rooms.delete(changes)
      }
    }
  }
}
