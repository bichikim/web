/* eslint-disable no-magic-numbers -- HTTP responses for seat admission outcomes. */
import {CallerFailures} from './caller-failures'
import {type RoomTicket} from './protocol'
import {resumeTicket} from './room-control'
import {closeSeatSession} from './room-stream'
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

export const admissionErrors = {
  invalid: {message: '이 대결방의 참전 링크를 확인하세요.', status: 403},
  invalidHandoff: {
    message: '이어하기 링크가 만료됐거나 이미 사용됐습니다. 새 링크를 받으세요.',
    status: 410,
  },
  limited: {message: '복구 요청이 너무 많습니다. 잠시 뒤 다시 시도하세요.', status: 429},
  tooManyFailures: {message: '입장 요청이 너무 많습니다. 잠시 뒤 다시 시도하세요.', status: 429},
}

export const roomUnavailable = '대결방을 찾을 수 없습니다. 초대 코드를 확인하세요.'

export class SeatAdmission {
  private readonly failures = new CallerFailures()

  constructor(private readonly readTime = Date.now) {}

  open(room: Room | undefined, request: EntryRequest): Admission {
    const {agent, caller, key, mode} = request
    const now = this.readTime()
    if (this.failures.blocked(caller, now)) {
      return {kind: 'tooManyFailures'}
    }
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
