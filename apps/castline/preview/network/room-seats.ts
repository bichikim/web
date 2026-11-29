import {randomBytes} from 'node:crypto'
import {type Side, SIDES} from '../duel/types'
import {type RoomTicket} from './protocol'

const KEY_BYTES = 24
const key = (): string => randomBytes(KEY_BYTES).toString('base64url')

export class RoomSeats {
  private readonly keys: Record<Side, string> = {opponent: key(), wizard: key()}
  private readonly readers = new Map<string, RoomTicket>()
  private readonly controllers: Partial<Record<Side, string>> = {}

  constructor(private readonly code: string) {}

  playerKey(side: Side): string {
    return this.keys[side]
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

  join(side: Side): RoomTicket | null {
    return this.claimed(side) ? null : this.handoff(side)
  }

  handoff(side: Side): RoomTicket {
    const ticket = this.issue(side)
    this.takeControl(ticket)
    return ticket
  }

  recover(playerKey: string): RoomTicket | null {
    const side = SIDES.find((candidate) => this.keys[candidate] === playerKey)
    return side === undefined ? null : (this.join(side) ?? this.issue(side))
  }

  private issue(side: Side): RoomTicket {
    const ticket = {code: this.code, side, token: key()}
    this.readers.set(ticket.token, ticket)
    return ticket
  }
}
