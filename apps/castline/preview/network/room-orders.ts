/* eslint-disable no-magic-numbers -- HTTP statuses returned by the shared order placement boundary. */
import {prepare} from '../duel/prepare'
import {resolvePhase} from '../duel/resolve-phase'
import {type Phase, type Side} from '../duel/types'
import {type ScriptResult} from '../tactics/execute'
import {createServerTactics} from '../tactics/run-server-tactic'
import {skippedTactic, type TacticSubmission} from '../tactics/source'
import {tacticContext} from '../tactics/tactic-context'
import {type RoomResponse, type RoomTicket} from './protocol'
import {broadcast} from './room-stream'
import {type Rooms} from './rooms'
import {CallerFailures} from './caller-failures'
import {type Room} from './types'

const has = (room: Room, side: Side): boolean => Object.hasOwn(room.orders, side)
const missingRoom: SubmissionResult = {
  status: 404,
  value: {message: '대결방을 찾을 수 없습니다.'},
}

export interface SubmissionResult {
  readonly status: number
  readonly value: RoomResponse & {readonly ok?: true}
}

function submissionPhase(room: Room, seat: RoomTicket, revision: number): Phase | SubmissionResult {
  if (!room.seats.canControl(seat)) {
    return {
      status: 403,
      value: {message: '이 연결은 보기 전용입니다. 조작을 이어받은 뒤 주문하세요.'},
    }
  }
  const {phase} = room.duel
  if (revision !== room.revision) {
    return {
      status: 409,
      value: {message: '전투 단계가 바뀌었습니다. 현재 화면에서 다시 제출하세요.'},
    }
  }
  if (!room.seats.claimed('opponent') || has(room, seat.side) || phase === 'ended') {
    return {status: 409, value: {message: '현재 단계에서 주문을 제출할 수 없습니다.'}}
  }
  return phase
}

function submit(
  room: Room,
  side: Side,
  {base, source}: TacticSubmission,
  chosen: ScriptResult,
): SubmissionResult {
  const {duel} = room
  if (!chosen.ok) {
    return {status: 422, value: {issue: chosen.issue}}
  }
  const ready = prepare(duel, side, chosen.orders)
  if (!ready.ok) {
    return {status: 422, value: {message: ready.message}}
  }
  const now = room.readTime()
  room.orders[side] = chosen.orders
  const skip = base === undefined && !source.trim()
  room.scripts[side] = {
    source: source.trim() ? source : (base ?? ''),
    trace: skip ? skippedTactic : chosen.trace,
  }
  if (base !== undefined) {
    room.strategies[side] = base
  }
  if (has(room, 'wizard') && has(room, 'opponent')) {
    const result = resolvePhase(duel, room.orders.wizard ?? null, room.orders.opponent ?? null)
    if (!result.ok) {
      room.orders = {}
      room.scripts = {}
      broadcast(room)
      return {status: 409, value: {message: result.message}}
    }
    room.duel = result.duel
    room.lastProgressAt = now
    room.history.push({
      packet: {after: result.duel, before: duel, events: result.events},
      scripts: room.scripts,
    })
    if (result.duel.phase === 'ended') {
      room.replays.save(room.match, room.history)
    }
    room.revision += 1
    room.orders = {}
    room.scripts = {}
  }
  room.lastActiveAt = now
  broadcast(room, now)
  return {status: 200, value: {ok: true}}
}

interface OrderRequest extends TacticSubmission {
  readonly caller: string
  readonly revision: number
}

export type PlaceOrder = (
  room: Room,
  seat: RoomTicket,
  request: OrderRequest,
) => Promise<SubmissionResult>

export function createOrderPlacement(rooms: Rooms | undefined, entry: URL): PlaceOrder {
  const run = createServerTactics(entry)
  const failures = new CallerFailures()
  const limited: SubmissionResult = {
    status: 429,
    value: {message: '전술 오류가 반복됐습니다. 잠시 뒤 다시 시도하세요.'},
  }
  const unavailable: SubmissionResult = {
    status: 503,
    value: {message: '전술을 실행할 수 없습니다. 잠시 뒤 다시 시도하세요.'},
  }

  return async (room, seat, {base, caller, revision, source}) => {
    if (rooms && rooms.get(room.code) !== room) {
      return missingRoom
    }
    const phase = submissionPhase(room, seat, revision)
    if (typeof phase !== 'string') {
      return phase
    }
    if (room.pending.has(seat.side)) {
      return {status: 409, value: {message: '이미 이 자리의 주문을 처리하고 있습니다.'}}
    }
    const order = {base, source}
    if (base === undefined && source === '') {
      return submit(room, seat.side, order, {ok: true, orders: [], trace: skippedTactic})
    }
    if (failures.blocked(caller, room.readTime())) {
      return limited
    }
    room.pending.add(seat.side)
    try {
      const result = await run(caller, {
        ...order,
        context: tacticContext(room.duel, seat.side),
        phase,
      }).catch(() => {
        failures.record(caller, room.readTime())
        return null
      })
      if (!result) {
        return unavailable
      }
      if (!result.ok) {
        failures.record(caller, room.readTime())
      }
      const current = submissionPhase(room, seat, revision)
      if (typeof current !== 'string') {
        return current
      }
      if (rooms && rooms.get(room.code) !== room) {
        return missingRoom
      }
      const submitted = submit(room, seat.side, order, result)
      if (result.ok && submitted.status === 422) {
        failures.record(caller, room.readTime())
      }
      return submitted
    } catch {
      return unavailable
    } finally {
      room.pending.delete(seat.side)
    }
  }
}
