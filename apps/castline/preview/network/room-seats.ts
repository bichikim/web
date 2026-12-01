import {randomBytes} from 'node:crypto'
import {type Side, SIDES} from '../duel/types'
import {type RoomTicket} from './protocol'

const KEY_BYTES = 24
const MAX_SESSIONS_PER_SIDE = 8
const MAX_TRANSFERS_PER_WINDOW = 2
const TRANSFER_WINDOW_MS = 5_000
const key = (): string => randomBytes(KEY_BYTES).toString('base64url')

export class RoomSeats {
  private invitation: string | undefined = key()
  private readonly recoveryKeys: Partial<Record<Side, string>> = {}
  private readonly readers = new Map<string, RoomTicket>()
  private readonly controllers: Partial<Record<Side, string>> = {}
  private readonly transfers: Partial<Record<Side, readonly number[]>> = {}

  constructor(private readonly code: string) {}

  invitationKey(): string | undefined {
    return this.invitation
  }

  recoveryKey(seat: RoomTicket): string {
    const issued = this.readers.get(seat.token)
    const recovery = this.recoveryKeys[seat.side]
    if (issued?.side !== seat.side || recovery === undefined) {
      throw new Error('이 대결방의 플레이어 연결이 필요합니다.')
    }
    return recovery
  }

  controller(side: Side): string | undefined {
    return this.controllers[side]
  }

  claimed(side: Side): boolean {
    return this.controller(side) !== undefined
  }

  authorize(token: string | null | undefined): RoomTicket | null {
    return token ? (this.readers.get(token) ?? null) : null
  }

  canControl({side, token}: RoomTicket): boolean {
    return this.controllers[side] === token
  }

  takeControl({side, token}: RoomTicket): boolean {
    if (this.controllers[side] === token || this.readers.get(token)?.side !== side) {
      return false
    }
    this.controllers[side] = token
    return true
  }

  reserveTransfer(side: Side, now: number): boolean {
    const recent = (this.transfers[side] ?? []).filter((time) => time > now - TRANSFER_WINDOW_MS)
    if (recent.length >= MAX_TRANSFERS_PER_WINDOW) {
      return false
    }
    this.transfers[side] = [...recent, now]
    return true
  }

  join(side: Side): RoomTicket | null {
    return this.claimed(side) ? null : this.handoff(side)
  }

  handoff(side: Side): RoomTicket {
    if (side === 'opponent') {
      this.invitation = undefined
    }
    this.recoveryKeys[side] ??= key()
    const ticket = this.issue(side)
    this.takeControl(ticket)
    return ticket
  }

  recover(playerKey: string): RoomTicket | null {
    if (this.invitation === playerKey) {
      return this.join('opponent')
    }
    const side = SIDES.find((candidate) => this.recoveryKeys[candidate] === playerKey)
    return side === undefined ? null : this.issue(side)
  }

  private issue(side: Side): RoomTicket {
    const sessions = [...this.readers.values()].filter((seat) => seat.side === side)
    if (sessions.length >= MAX_SESSIONS_PER_SIDE) {
      const oldestViewer = sessions.find((seat) => !this.canControl(seat))
      if (oldestViewer) {
        this.readers.delete(oldestViewer.token)
      }
    }
    const ticket = {code: this.code, side, token: key()}
    this.readers.set(ticket.token, ticket)
    return ticket
  }
}
