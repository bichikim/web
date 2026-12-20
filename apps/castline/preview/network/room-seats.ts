import {randomBytes} from 'node:crypto'
import {type Side, SIDES} from '../duel/types'
import {type RoomTicket} from './protocol'

const KEY_BYTES = 24
const MAX_SESSIONS_PER_SIDE = 8
const TRANSFER_WINDOW = {duration: 5_000, limit: 2}
const RECOVERY_WINDOW = {duration: 10_000, limit: 8}
const key = (): string => randomBytes(KEY_BYTES).toString('base64url')

interface RecoverySession {
  readonly seat: RoomTicket
  readonly evicted: string | undefined
}

interface RecoveredSeat extends RecoverySession {
  readonly kind: 'recovered'
}

export type SeatClaim =
  | {readonly kind: 'invalid' | 'limited'}
  | {readonly kind: 'joined'; readonly seat: RoomTicket}
  | RecoveredSeat

type SeatAdmissions = Partial<Record<Side, readonly number[]>>

export interface SavedSeats {
  readonly controllers: Partial<Record<Side, string>>
  readonly invitation?: string
  readonly readers: readonly RoomTicket[]
  readonly recoveries: SeatAdmissions
  readonly recoveryKeys: Partial<Record<Side, string>>
  readonly transfers: SeatAdmissions
}

function admit(
  admissions: SeatAdmissions,
  side: Side,
  now: number,
  {duration, limit}: {duration: number; limit: number},
): boolean {
  const recent = (admissions[side] ?? []).filter((time) => time > now - duration)
  if (recent.length >= limit) {
    return false
  }
  admissions[side] = [...recent, now]
  return true
}

export class RoomSeats {
  private invitation: string | undefined = key()
  private readonly recoveryKeys: Partial<Record<Side, string>> = {}
  private readonly readers = new Map<string, RoomTicket>()
  private readonly controllers: Partial<Record<Side, string>> = {}
  private readonly transfers: SeatAdmissions = {}
  private readonly recoveries: SeatAdmissions = {}

  constructor(
    private readonly code: string,
    saved?: SavedSeats,
  ) {
    if (saved) {
      this.invitation = saved.invitation
      Object.assign(this.controllers, saved.controllers)
      Object.assign(this.recoveries, saved.recoveries)
      Object.assign(this.recoveryKeys, saved.recoveryKeys)
      Object.assign(this.transfers, saved.transfers)
      for (const seat of saved.readers) {
        this.readers.set(seat.token, seat)
      }
    }
  }

  save(): SavedSeats {
    return {
      controllers: this.controllers,
      invitation: this.invitation,
      readers: [...this.readers.values()],
      recoveries: this.recoveries,
      recoveryKeys: this.recoveryKeys,
      transfers: this.transfers,
    }
  }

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
    return admit(this.transfers, side, now, TRANSFER_WINDOW)
  }

  join(side: Side): RoomTicket | null {
    return this.claimed(side) ? null : this.handoff(side)
  }

  handoff(side: Side): RoomTicket {
    if (side === 'opponent') {
      this.invitation = undefined
    }
    this.recoveryKeys[side] ??= key()
    const {seat} = this.issue(side)
    this.takeControl(seat)
    return seat
  }

  claim(playerKey: string, now: number): SeatClaim {
    if (this.invitation === playerKey) {
      const seat = this.join('opponent')
      return seat === null ? {kind: 'invalid'} : {kind: 'joined', seat}
    }
    const side = SIDES.find((candidate) => this.recoveryKeys[candidate] === playerKey)
    if (side === undefined) {
      return {kind: 'invalid'}
    }
    return admit(this.recoveries, side, now, RECOVERY_WINDOW)
      ? {kind: 'recovered', ...this.issue(side)}
      : {kind: 'limited'}
  }

  private issue(side: Side): RecoverySession {
    const sessions = [...this.readers.values()].filter((seat) => seat.side === side)
    const oldestViewer =
      sessions.length >= MAX_SESSIONS_PER_SIDE
        ? sessions.find((seat) => !this.canControl(seat))
        : undefined
    const evicted = oldestViewer?.token
    if (evicted !== undefined) {
      this.readers.delete(evicted)
    }
    const seat = {code: this.code, side, token: key()}
    this.readers.set(seat.token, seat)
    return {evicted, seat}
  }
}
