import {canBlockProjectile, otherSide} from '../duel/board'
import {projectileImpactDamage} from '../duel/combat'
import {TRAPS} from '../duel/catalog'
import {findSpell} from '../duel/prepare'
import {type Duel, type Side} from '../duel/types'

export function tacticContext(duel: Duel, side: Side) {
  function wizard(id: Side) {
    const unit = duel.fighters[id]
    const cue = [...duel.casting, ...duel.flying].find((spell) => spell.source === id)
    return {
      altitude: unit.airborne > 0 ? 'airborne' : 'grounded',
      castType: cue?.precision ?? null,
      cue: cue
        ? {
            direction: cue.direction,
            element: cue.element,
            position: cue.target.position,
            size: cue.size,
            target: cue.target.side,
          }
        : null,
      effects: {
        barrier: unit.barrier,
        burn: unit.burn,
        cover: unit.cover,
        guard: unit.guard,
        ward: unit.ward,
      },
      elementalMana: {
        dark: unit.mana.dark,
        earth: unit.mana.earth,
        fire: unit.mana.fire,
        light: unit.mana.light,
        water: unit.mana.water,
        wind: unit.mana.wind,
      },
      hp: unit.hp,
      id,
      lastAction: unit.lastAction,
      mana: unit.mana.mana,
      trapCount: unit.traps.length,
      traps: unit.traps.map((trap) => ({
        activeIn: Math.max(0, trap.from - duel.turn),
        element: trap.element ?? TRAPS[trap.id as keyof typeof TRAPS]?.element ?? 'mana',
        remaining: trap.through - Math.max(duel.turn, trap.from) + 1,
        ...(id === side ? {id: trap.id} : {}),
      })),
    }
  }
  return {
    enemy: wizard(otherSide(side)),
    ground: {
      enemy: duel.terrain[otherSide(side)],
      frozen: duel.terrain[side].center?.status === 'frozen',
      self: duel.terrain[side],
    },
    incoming: duel.flying
      .filter((spell) => spell.target.side === side)
      .map((spell) => ({
        blockable: canBlockProjectile(spell),
        damage: projectileImpactDamage(duel, spell),
        direction: spell.direction,
        element: spell.element,
        id: spell.uid,
        ignoresSmoke: findSpell(spell.id).ignoresSmoke === true,
        position: spell.target.position,
        size: spell.size,
        spell: spell.id,
      })),
    self: wizard(side),
    summons: duel.summons.map((unit) => ({
      ...unit,
      turnsUntilAttack: unit.attacksAt === null ? null : Math.max(0, unit.attacksAt - duel.turn),
    })),
    turn: duel.turn,
  }
}

export type TacticContext = ReturnType<typeof tacticContext>
