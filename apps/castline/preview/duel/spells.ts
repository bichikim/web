/* eslint-disable no-magic-numbers -- Values follow the authored spell rules. */
import {nearby, occupants, sideName} from './board'
import {SPELL_NAMES, TRAP_TURNS, TRAPS} from './catalog'
import {addSummon, type Combat, damageUnit, grounded, heal} from './combat'
import {findSpell} from './prepare'
import {type Cast, POSITIONS} from './types'

export function support(combat: Combat, cast: Cast): void {
  const {duel, events} = combat
  const {id, source, target} = cast
  const self = duel.fighters[source]
  const position = {position: 'center', side: source} as const
  switch (id) {
    case 'guard':
      self.guard += 3
      events.push({
        kind: 'guard',
        side: source,
        target: position,
        text: `${sideName(source)} · 돌 보호막 HP 3`,
      })
      break
    case 'ward':
      self.ward = 3
      self.wardUsed = false
      break
    case 'quick-guard':
      self.quickGuard += duel.terrain[source].center?.status === 'frozen' ? 1 : 2
      events.push({
        kind: 'guard',
        side: source,
        target: position,
        text: `${sideName(source)} · 찰나 막기 HP ${self.quickGuard}`,
      })
      break
    case 'ice-cover':
      delete duel.terrain[source].center
      self.cover = 2
      self.coverUntil = duel.turn + 1
      break
    case 'prepare-barrier':
      self.barrier = 4
      self.barrierUntil = duel.turn + 1
      break
    case 'frost-field':
      for (const slot of POSITIONS) {
        combat.fields.push({duration: 2, position: slot, side: target.side, status: 'frozen'})
      }
      break
    case 'summon-dragon':
      addSummon(combat, cast)
      break
    case 'arm':
      if (cast.trap) {
        const {name} = TRAPS[cast.trap as keyof typeof TRAPS]
        self.traps.push({from: duel.turn + 1, id: cast.trap, through: duel.turn + TRAP_TURNS})
        events.push({
          kind: 'trap',
          privateTo: source,
          side: source,
          text: `${sideName(source)} · ${name} 설치 · 다음 턴부터 ${TRAP_TURNS}턴`,
        })
      }
      break
    case 'hex': {
      const enemy = duel.fighters[target.side]
      if (damageUnit(combat, target.side, 1, cast) > 0) {
        const due = enemy.burn > 0 && enemy.burnFrom <= duel.turn
        enemy.burn = 2 + Number(due)
        enemy.burnFrom = due ? duel.turn : duel.turn + 1
      }
      break
    }
  }
}

export function applyDirect(combat: Combat, cast: Cast): void {
  const {duel} = combat
  const {id, source, target, unit} = cast
  const spell = findSpell(id)
  const base = spell.onCastEffects?.any?.[0]?.effects[0]
  const amount = typeof base?.hp === 'number' ? -base.hp : 0
  switch (id) {
    case 'consume': {
      const summoned = duel.summons.find(
        (entry) => entry.id === unit && entry.owner === source && entry.hp > 0,
      )
      if (summoned) {
        heal(combat, source, Math.floor(summoned.hp / 2))
        summoned.hp = 0
      } else {
        combat.events.push({kind: 'counter', side: source, text: '컨슘 대상이 사라졌습니다.'})
      }
      return
    }
    case 'chain-lightning':
      applyChain(combat, cast, amount)
      return
    case 'dark-veil':
    case 'volcanic-eruption':
      applyField(combat, cast, amount)
      return
    case 'wind-cut':
    case 'earthquake':
    case 'thunderstorm':
      applyArea(combat, cast, amount)
      return
    default:
      support(combat, cast)
  }
}

function applyChain(combat: Combat, cast: Cast, amount: number): void {
  const {duel} = combat
  const {target, unit} = cast
  if (unit) {
    damageUnit(combat, unit, amount, cast)
  }
  const candidate = nearby(target.position)
    .map((position) =>
      duel.summons.find(
        (entry) =>
          entry.side === target.side &&
          entry.position === position &&
          entry.hp > 0 &&
          duel.terrain[target.side][position]?.status === 'water',
      ),
    )
    .find((entry) => entry !== undefined)
  if (candidate) {
    damageUnit(combat, candidate.id, 2, cast)
  }
}

function applyField(combat: Combat, cast: Cast, amount: number): void {
  const {id, target} = cast
  const spell = findSpell(id)
  const effect = spell.onCastEffects?.any?.find(({target: name}) => name === 'selectedGround')
    ?.effects[0]
  if (effect?.status && effect.duration !== undefined) {
    combat.fields.push({...target, duration: effect.duration, status: effect.status})
  }
  if (id === 'volcanic-eruption') {
    for (const unit of occupants(combat.duel, target)) {
      if (grounded(combat.duel, unit)) {
        damageUnit(combat, unit, amount, cast)
      }
    }
  }
}

function applyArea(combat: Combat, cast: Cast, damage: number): void {
  const {id, target} = cast
  const positions = id === 'wind-cut' ? ([target.position, 'center'] as const) : POSITIONS
  for (const position of positions) {
    for (const unit of occupants(combat.duel, {position, side: target.side})) {
      if (id !== 'earthquake' || grounded(combat.duel, unit)) {
        damageUnit(combat, unit, damage, cast)
      }
    }
  }
}
