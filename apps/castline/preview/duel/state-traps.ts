/* eslint-disable no-magic-numbers -- State trap thresholds and effects follow the authored rules. */
import {otherSide} from './board'
import {MAX_HP} from './catalog'
import {type Combat, damageUnit, heal, recordTrap} from './combat'
import {type Fighter, type Side, SIDES} from './types'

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

function applyStateTrap(combat: Combat, id: string, side: Side): void {
  switch (id) {
    case 'elemental-harmony':
      combat.duel.fighters[side].harmony = true
      break
    case 'exploit-weak':
      damageUnit(combat, otherSide(side), 2)
      break
    case '666':
      damageUnit(combat, otherSide(side), 6)
      break
  }
}

export function applyStateTraps(combat: Combat): void {
  const {fighters} = combat.duel
  const recoveries: Side[] = []
  for (const side of SIDES) {
    const self = fighters[side]
    const enemy = fighters[otherSide(side)]
    for (const trap of self.traps.slice()) {
      if (matches(trap.id, self, enemy) && recordTrap(combat, side, trap)) {
        applyStateTrap(combat, trap.id, side)
        if (trap.id === 'exploit-weak') {
          recoveries.push(side)
        }
      }
    }
  }

  for (const side of recoveries) {
    if (fighters[side].hp > 0) {
      heal(combat, side, 2)
    }
  }
}
