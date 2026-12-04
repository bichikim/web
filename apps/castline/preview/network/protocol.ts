import {type BattleEvent, type Duel, type PhasePacket, type Side} from '../duel/types'
import {type Issue} from '../tactics/execute'
import {type TacticTrace} from '../tactics/source'

export interface LogRow {
  turn: number
  phase: Duel['phase']
  events: readonly BattleEvent[]
  source?: string
  trace?: TacticTrace
}

export interface ReplaySummary {
  readonly id: number
  readonly phaseCount: number
  readonly turn: number
  readonly winner: Side | 'draw'
  readonly finalHp: Readonly<Record<Side, number>>
}

export interface ReplayFrame extends LogRow, PhasePacket {
  readonly events: PhasePacket['events']
}

export interface DuelReplay {
  readonly match: ReplaySummary
  readonly frames: readonly ReplayFrame[]
  readonly nextOffset: number | null
}

export interface RoomTicket {
  code: string
  token: string
  side: Side
}

export interface RoomLinks {
  readonly playerPath: string
  readonly watchPath: string
  readonly invitationPath?: string
}

export interface RoomSnapshot {
  code: string
  base?: string
  canControl: boolean
  side: Side
  ready: boolean
  joined: boolean
  hasReplay: boolean
  match: number
  revision: number
  duel: Duel
  submitted: Record<Side, boolean>
  connected: Record<Side, boolean>
  history: readonly LogRow[]
  last: PhasePacket | null
}

export interface RoomResponse {
  message?: string
  issue?: Issue
}
