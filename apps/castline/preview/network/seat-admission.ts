import {CallerFailures} from './caller-failures'
import {type RoomTicket} from './protocol'
import {resumeTicket} from './room-control'
import {closeSeatSession} from './room-stream'
import {type Rooms} from './rooms'
import {type Room} from './types'

interface EntryRequest {
  readonly caller: string
  readonly mode: 'player' | 'handoff'
  readonly key: string | undefined
  readonly agent?: boolean
}

interface AdmittedSeat {
  readonly kind: 'joined' | 'recovered' | 'resumed'
  readonly room: Room
  readonly seat: RoomTicket
}

type Admission =
  | AdmittedSeat
  | {readonly kind: 'invalid' | 'invalidHandoff' | 'limited' | 'tooManyFailures'}

export class SeatAdmission {
  private readonly failures = new CallerFailures()

  constructor(private readonly rooms: Rooms) {}

  open(code: string, request: EntryRequest): Admission {
    const {agent, caller, key, mode} = request
    const now = this.rooms.readTime()
    if (this.failures.blocked(caller, now)) {
      return {kind: 'tooManyFailures'}
    }
    const room = this.rooms.get(code)
    if (room !== undefined && key !== undefined) {
      if (mode === 'handoff') {
        const seat = resumeTicket(room, key, now, agent)
        if (seat !== null) {
          return {kind: 'resumed', room, seat}
        }
      } else {
        const claim = room.seats.claim(key, now)
        if (claim.kind === 'limited') {
          return claim
        }
        if ('seat' in claim) {
          const {kind, seat} = claim
          if (kind === 'recovered' && claim.evicted !== undefined) {
            closeSeatSession(room, seat.side, claim.evicted)
          }
          return {kind, room, seat}
        }
      }
    }
    this.failures.record(caller, now)
    return {kind: mode === 'handoff' ? 'invalidHandoff' : 'invalid'}
  }
}
