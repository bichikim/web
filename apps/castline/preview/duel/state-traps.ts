/* eslint-disable no-magic-numbers -- State trap thresholds and effects follow the authored rules. */
import {otherSide} from './board'
import {MAX_HP} from './catalog'
import {type Combat, damageUnit, heal, recordTrap} from './combat'
import {type Fighter, SIDES} from './types'

function matches(id: string, self: Fighter, enemy: Fighter): boolean {
  switch (id) {
    case 'elemental-harmony':
      return (['fire', 'water', 'wind', 'earth'] as const).every(
        (element) => self.mana[element] >= 1,
      )
    case 'exploit-weak':
      return enemy.mana.mana === 0 && enemy.hp < MAX_HP
    case '666':
      return [enemy.hp, ...Object.values(enemy.mana)].filter((value) => value === 6).length >= 3
    default:
      return false
  }
}

export function applyStateTraps(combat: Combat): void {
  const {fighters} = combat.duel
  const triggered = SIDES.flatMap((side) => {
    const self = fighters[side]
    const enemy = fighters[otherSide(side)]
    return self.traps.filter(({id}) => matches(id, self, enemy)).map((trap) => ({side, trap}))
  }).filter(({side, trap}) => recordTrap(combat, side, trap))

  for (const {side, trap} of triggered) {
    switch (trap.id) {
      case 'elemental-harmony':
        fighters[side].harmony = true
        break
      case 'exploit-weak':
        damageUnit(combat, otherSide(side), 2)
        break
      case '666':
        damageUnit(combat, otherSide(side), 6)
        break
    }
  }

  for (const {side, trap} of triggered) {
    if (trap.id === 'exploit-weak' && fighters[side].hp > 0) {
      heal(combat, side, 2)
    }
  }
}
