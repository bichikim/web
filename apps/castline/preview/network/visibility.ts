import {TRAPS} from '../duel/catalog'
import {type BattleEvent, type Duel, type PhasePacket, type Side, SIDES} from '../duel/types'

export function publicDuel(duel: Duel, side?: Side): Duel {
  const copy = structuredClone(duel)
  for (const position of SIDES) {
    if (position !== side) {
      const fighter = copy.fighters[position]
      fighter.traps = fighter.traps.map(({id, from, through, element}) => ({
        element: element ?? TRAPS[id as keyof typeof TRAPS]?.element ?? 'mana',
        from,
        id: '',
        through,
      }))
    }
  }
  return copy
}

export function publicEvents(events: readonly BattleEvent[], side?: Side): BattleEvent[] {
  return events
    .filter((event) => !event.privateTo || event.privateTo === side)
    .map((event) => {
      if (event.cast?.source !== side && event.cast?.trap) {
        const {trap, ...cast} = event.cast
        return {...event, cast}
      }
      return event
    })
}

export function publicPacket(packet: PhasePacket, side?: Side): PhasePacket {
  return {
    after: publicDuel(packet.after, side),
    before: publicDuel(packet.before, side),
    events: publicEvents(packet.events, side),
  }
}
