import {randomBytes} from 'node:crypto'
import {type PhasePacket, type Side, SIDES} from '../duel/types'
import {type DuelReplay, type LogRow, type ReplaySummary} from './protocol'
import {publicDuel, publicEvents} from './visibility'

export type PrivateLogs = Partial<Record<Side, Pick<LogRow, 'source' | 'trace'>>>

export interface RecordedPhase {
  readonly packet: PhasePacket
  readonly scripts: PrivateLogs
}

export interface ReplaySelection {
  readonly id?: number
  readonly offset?: number
  readonly limit?: number
}

export interface RecordedMatch {
  readonly analysis: Partial<Record<Side, {readonly token: string; readonly expires: number}>>
  readonly match: ReplaySummary
  readonly phases: readonly RecordedPhase[]
}

const REPLAY_LIMIT = 8
const ANALYSIS_LIFETIME_MS = 3_600_000
const TOKEN_BYTES = 24

export function recordedLog({packet, scripts}: RecordedPhase, side?: Side): LogRow {
  return {
    ...(side === undefined ? {} : scripts[side]),
    events: publicEvents(packet.events, side),
    phase: packet.before.phase,
    turn: packet.before.turn,
  }
}

export class ReplayArchive {
  private matches: RecordedMatch[]

  constructor(saved: readonly RecordedMatch[] = []) {
    this.matches = [...saved]
  }

  records(): readonly RecordedMatch[] {
    return this.matches
  }

  get available(): boolean {
    return this.matches.length > 0
  }

  save(id: number, phases: readonly RecordedPhase[]): void {
    const final = phases.at(-1)?.packet.after
    if (!final || final.winner === null || final.phase !== 'ended') {
      return
    }
    const match: ReplaySummary = {
      finalHp: {opponent: final.fighters.opponent.hp, wizard: final.fighters.wizard.hp},
      id,
      phaseCount: phases.length,
      turn: final.turn,
      winner: final.winner,
    }
    this.matches = [{analysis: {}, match, phases: phases.slice()}, ...this.matches].slice(
      0,
      REPLAY_LIMIT,
    )
  }

  list(): readonly ReplaySummary[] {
    return this.matches.map(({match}) => match)
  }

  issueAnalysis(id: number, side: Side, now: number): string | null {
    const recording = this.matches.find((entry) => entry.match.id === id)
    if (!recording) {
      return null
    }
    const token = randomBytes(TOKEN_BYTES).toString('base64url')
    recording.analysis[side] = {expires: now + ANALYSIS_LIFETIME_MS, token}
    return token
  }

  authorizeAnalysis(token: string, now: number): {id: number; side: Side} | null {
    for (const {analysis, match} of this.matches) {
      const side = SIDES.find((side) => {
        const grant = analysis[side]
        return grant?.token === token && grant.expires > now
      })
      if (side !== undefined) {
        return {id: match.id, side}
      }
    }
    return null
  }

  read(side: Side, {id, offset = 0, limit}: ReplaySelection): DuelReplay | null {
    const recording =
      id === undefined ? this.matches[0] : this.matches.find((entry) => entry.match.id === id)
    if (!recording) {
      return null
    }
    const {match, phases} = recording
    const end = limit === undefined ? phases.length : offset + limit
    return {
      frames: phases.slice(offset, end).map((phase) => ({
        ...recordedLog(phase, side),
        after: publicDuel(phase.packet.after, side),
        before: publicDuel(phase.packet.before, side),
      })),
      match,
      nextOffset: end < phases.length ? end : null,
    }
  }
}
