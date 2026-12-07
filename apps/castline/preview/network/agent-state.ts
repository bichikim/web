import {canBlockProjectile} from '../duel/board'
import {SPELL_NAMES} from '../duel/catalog'
import {findSpell} from '../duel/prepare'
import {type Cast} from '../duel/types'
import {tacticContext} from '../tactics/tactic-context'
import {type LogRow, type RoomSnapshot} from './protocol'

const castClue = (cast: Cast) => ({
  direction: cast.direction,
  element: cast.element,
  id: cast.uid,
  ignoresSmoke: findSpell(cast.id).ignoresSmoke === true,
  name: SPELL_NAMES[cast.id],
  size: cast.size,
  source: cast.source,
  spell: cast.id,
  target: cast.target,
})

export const agentLog = ({events, phase, source, trace, turn}: LogRow) => ({
  events: events.map(({text}) => text),
  phase,
  source,
  trace,
  turn,
})

export function agentState(snapshot: RoomSnapshot, cursor: number) {
  const {base, canControl, code, connected, duel, history, joined, revision, side, submitted} =
    snapshot
  const {enemy, ground, self, summons} = tacticContext(duel, side)
  const canSubmit = canControl && joined && duel.phase !== 'ended' && !submitted[side]
  return {
    base,
    canCast: canSubmit && !duel.casting.some((cast) => cast.source === side),
    canControl,
    canSubmit,
    casting: duel.casting.map(castClue),
    connected,
    cursor,
    enemy,
    ground,
    joined,
    last: history.length ? agentLog(history[history.length - 1]) : null,
    phase: duel.phase,
    projectiles: duel.flying.map((cast) => ({
      ...castClue(cast),
      baseDamage: cast.damage,
      blockable: canBlockProjectile(cast),
      redirectable: true,
    })),
    revision,
    roomCode: code,
    self,
    side,
    submitted,
    summons,
    turn: duel.turn,
    winner: duel.winner,
  }
}
