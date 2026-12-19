/* eslint-disable no-magic-numbers -- Damage and summoned unit values follow the duel rules. */
import {canBlockProjectile, nearby, occupants, otherSide, sideName, spendTrap} from './board'
import {MAX_HP, POS_NAMES, SPELL_NAMES, TRAPS} from './catalog'
import {type GroundChange} from './ground'
import {findSpell} from './prepare'
import {
  ADJACENT,
  type BattleEvent,
  type Cast,
  type Duel,
  type Location,
  type Side,
  type Summon,
  type Trap,
} from './types'

export interface Combat {
  duel: Duel
  events: BattleEvent[]
  fields: GroundChange[]
  preparedBarriers: Map<Side, number>
}

const PROTECTED_ELEMENTS = ['earth', 'fire', 'water', 'wind'] as const

export function recordTrap(combat: Combat, side: Side, trap: string | Trap): boolean {
  if (!spendTrap(combat.duel.fighters[side], trap, combat.duel.turn)) {
    return false
  }
  const id = typeof trap === 'string' ? trap : trap.id
  const definition = TRAPS[id as keyof typeof TRAPS]
  combat.events.push({kind: 'trap', side, text: `${sideName(side)} · ${definition.name} 발동`})
  return true
}

export function recordMatchingTraps(combat: Combat, side: Side, id: keyof typeof TRAPS): number {
  let activated = 0
  for (const trap of combat.duel.fighters[side].traps.slice()) {
    if (trap.id === id && recordTrap(combat, side, trap)) {
      activated += 1
    }
  }
  return activated
}

export function killSummons(combat: Combat): void {
  const {duel, events} = combat
  const defeated = duel.summons.filter(({hp}) => hp <= 0)
  duel.summons = duel.summons.filter(({hp}) => hp > 0)
  for (const unit of defeated) {
    const {element, reward, side, position} = unit
    duel.fighters[side].mana[element] += reward
    const location = `${sideName(side)} ${POS_NAMES[position]}`
    const gained = reward ? ` · ${element} 마나 +${reward}` : ''
    events.push({
      kind: 'impact',
      target: {position, side},
      text: `${location} · ${SPELL_NAMES[unit.spell]} 제거${gained}`,
    })
  }
}

interface DamageProtection {
  readonly element: Cast['element']
  readonly pierce?: boolean
  readonly projectile?: boolean
}

function protect(
  combat: Combat,
  origin: DamageProtection | null,
  side: Side,
  damage: number,
): number {
  const fighter = combat.duel.fighters[side]
  const cover = origin?.projectile ? Math.min(damage, fighter.cover) : 0
  if (cover > 0) {
    fighter.cover = 0
  }
  let remaining = damage - cover
  const barrier = Math.min(remaining, fighter.barrier)
  if (barrier > 0) {
    fighter.barrier = 0
  }
  remaining -= barrier
  const guard = Math.min(remaining, Math.max(fighter.guard - (origin?.pierce ? 2 : 0), 0))
  fighter.guard -= guard
  remaining -= guard
  if (remaining > 0 && fighter.ward > 0 && !fighter.wardUsed) {
    fighter.wardUsed = true
    remaining -= 1
  }
  if (
    remaining > 0 &&
    fighter.harmony &&
    origin &&
    PROTECTED_ELEMENTS.some((element) => origin.element === element)
  ) {
    fighter.harmony = false
    remaining = 0
  }
  if (remaining < damage) {
    combat.events.push({
      amount: damage - remaining,
      kind: 'guard',
      side,
      text: `${sideName(side)} · 보호 효과로 피해 ${damage - remaining} 흡수`,
    })
  }
  return remaining
}

export function damageUnit(
  combat: Combat,
  id: string,
  amount: number,
  origin: Cast | Summon | null = null,
): number {
  if (amount <= 0) {
    return 0
  }
  const {duel, events} = combat
  const cast = origin !== null && 'projectile' in origin ? origin : null
  if (id === 'wizard' || id === 'opponent') {
    const fighter = duel.fighters[id]
    const before = fighter.hp
    if (before <= 0) {
      return 0
    }
    const damage = Math.min(before, protect(combat, origin, id, amount))
    fighter.hp -= damage
    if (damage > 0) {
      events.push({
        amount: damage,
        ...(cast ? {cast, spell: cast.id} : {}),
        kind: 'impact',
        side: id,
        target: {position: 'center', side: id},
        text: `${sideName(id)} 피해 ${damage} · HP ${before} → ${fighter.hp}`,
      })
      if (
        cast?.element === 'wind' &&
        cast.advanced !== 'lightning' &&
        recordMatchingTraps(combat, id, 'wind-surf') > 0
      ) {
        fighter.airborne = 3
      }
    }
    return damage
  }
  const unit = duel.summons.find((entry) => entry.id === id)
  if (!unit || unit.hp <= 0) {
    return 0
  }
  const before = unit.hp
  const damage = Math.min(before, amount)
  unit.hp -= damage
  events.push({
    amount: damage,
    ...(cast ? {cast, spell: cast.id} : {}),
    kind: 'impact',
    target: {position: unit.position, side: unit.side},
    text: `${SPELL_NAMES[unit.spell]} 피해 ${damage} · HP ${before} → ${unit.hp}`,
  })
  return damage
}

export function heal(combat: Combat, side: Side, amount: number): void {
  const fighter = combat.duel.fighters[side]
  const healed = Math.min(MAX_HP - fighter.hp, amount)
  if (healed > 0) {
    fighter.hp += healed
    combat.events.push({
      amount: healed,
      kind: 'mana',
      side,
      text: `${sideName(side)} · HP +${healed}`,
    })
  }
}

export function damageGround(
  combat: Combat,
  location: Location,
  amount: number,
  cast: Cast | null = null,
): void {
  for (const id of occupants(combat.duel, location)) {
    damageUnit(combat, id, amount, cast)
  }
}

export function grounded(duel: Duel, id: string): boolean {
  if (id === 'wizard' || id === 'opponent') {
    return duel.fighters[id].airborne === 0
  }
  return duel.summons.find((entry) => entry.id === id)?.airborne !== true
}

export function addSummon(combat: Combat, cast: Cast): boolean {
  const {duel, events} = combat
  const spell = findSpell(cast.id)
  const stats = spell.stats?.[cast.size]
  const dragon = cast.id === 'summon-dragon'
  const {target} = cast
  if (!dragon && occupants(duel, target).length > 0) {
    return false
  }
  const hp = dragon ? 4 : (spell.hp ?? 1)
  duel.serial += 1
  const unit: Summon = {
    ...target,
    airborne: dragon,
    attack: dragon ? 4 : (spell.attackPower ?? 0),
    attacksAt: dragon ? duel.turn + 1 : null,
    delayed: false,
    element: cast.element,
    hp,
    id: `unit-${duel.serial}`,
    maxHp: hp,
    owner: cast.source,
    reward: (stats?.baseManaReward ?? 0) * (cast.element === 'mana' ? 1 : 2),
    size: dragon
      ? 'huge'
      : (stats?.summonSize ?? (spell.summonSize === 'large' ? 'large' : 'small')),
    spell: cast.id,
  }
  if (
    unit.size === 'huge' &&
    !unit.airborne &&
    recordTrap(combat, otherSide(cast.source), 'weakened-ground')
  ) {
    return true
  }
  duel.summons.push(unit)
  events.push({
    kind: 'summon',
    side: cast.source,
    spell: cast.id,
    target,
    text: `${sideName(cast.source)} · ${SPELL_NAMES[cast.id]} 배치`,
  })
  return true
}

export function projectileImpactDamage(duel: Duel, cast: Cast): number {
  const {airborne, burning} = flightBonus(duel, cast)
  return cast.damage + airborne + burning
}

function flightBonus(duel: Duel, cast: Cast) {
  if (!cast.bolt) {
    return {airborne: 0, burning: 0}
  }
  const airborne = cast.airborneBonus ?? 0
  const path = [
    {position: 'front', side: cast.source} as const,
    {position: 'front', side: cast.target.side} as const,
    cast.target,
  ]
  const burning = Number(
    path.some(({side, position}) => duel.terrain[side][position]?.status === 'burning'),
  )
  return {airborne, burning}
}

function flightDamage(combat: Combat, cast: Cast): number {
  const {airborne, burning} = flightBonus(combat.duel, cast)
  const damage = projectileImpactDamage(combat.duel, cast)
  if (damage > cast.damage) {
    const reasons = [
      ...(airborne > 0 ? [`공중 +${airborne}`] : []),
      ...(burning > 0 ? [`화염 지형 +${burning}`] : []),
    ].join(' · ')
    combat.events.push({
      cast,
      kind: 'modifier',
      side: cast.source,
      spell: cast.id,
      target: cast.target,
      text: `${sideName(cast.source)} ${SPELL_NAMES[cast.id]} · ${reasons} · 피해 ${cast.damage} → ${damage}`,
    })
  }
  return damage
}

function guardProjectile(
  combat: Combat,
  cast: Cast,
  damage: number,
  quick: boolean,
): {damage: number; intercepted: string | null} {
  const {duel, events} = combat
  if (!canBlockProjectile(cast)) {
    return {damage, intercepted: null}
  }
  const {side} = cast.target
  const fighter = duel.fighters[side]
  const selected = quick ? Math.min(fighter.quickGuard, damage) : 0
  if (selected > 0) {
    fighter.quickGuard -= selected
    events.push({
      amount: selected,
      cast,
      kind: 'guard',
      side,
      text: `${sideName(side)} · 찰나 막기 ${selected} 흡수 · 방벽 HP ${fighter.quickGuard}`,
    })
  }
  const boulder = duel.summons.find(
    (unit) =>
      unit.side === side && unit.position === 'front' && unit.size === 'large' && unit.hp > 0,
  )
  if (!boulder || damage === selected) {
    return {damage: damage - selected, intercepted: null}
  }
  const absorbed = Math.min(damage - selected, boulder.hp)
  damageUnit(combat, boulder.id, absorbed, cast)
  events.push({
    amount: absorbed,
    cast,
    kind: 'guard',
    side,
    text: `앞칸 대형 소환수 · 피해 ${absorbed} 흡수`,
  })
  return {damage: damage - selected - absorbed, intercepted: boulder.id}
}

function blast(combat: Combat, cast: Cast, damage: number, intercepted: string | null): void {
  const {duel} = combat
  const {side, position} = cast.target
  for (const id of occupants(duel, cast.target)) {
    damageUnit(combat, id, id === side ? damage : cast.damage, cast)
  }
  for (const adjacent of nearby(position)) {
    for (const id of occupants(duel, {position: adjacent, side})) {
      if (id !== intercepted) {
        damageUnit(combat, id, Math.round(cast.damage * 0.7), cast)
      }
    }
  }
  const spell = findSpell(cast.id)
  const bonus = spell.stats?.[cast.size]?.groundEffectBonusTurns ?? 0
  const effects = spell.onHitEffects?.[`${position}-${cast.direction}`] ?? []
  for (const ground of ADJACENT) {
    const entry = effects.find(({target}) => target === `castTarget.${ground}Ground`)
    const effect = entry?.effects[0]
    if (effect?.status && effect.duration !== undefined) {
      combat.fields.push({
        duration: effect.duration + bonus,
        position: ground,
        side,
        status: effect.status,
      })
    }
  }
}

function misses(duel: Duel, cast: Cast): boolean {
  if (findSpell(cast.id).ignoresSmoke) {
    return false
  }
  const dark = (location: Location): boolean => {
    const status = duel.terrain[location.side][location.position]?.status
    return status === 'steam' || status === 'dark-smoke'
  }
  return dark({position: 'center', side: cast.source}) || dark(cast.target)
}

export function landProjectile(combat: Combat, cast: Cast, quick: boolean): void {
  const {duel, events} = combat
  const {side, position} = cast.target
  if (misses(duel, cast)) {
    events.push({cast, kind: 'counter', side, text: '연막으로 투사체가 빗나갔습니다.'})
    return
  }
  const flight = flightDamage(combat, cast)
  if (
    position === 'center' &&
    cast.id !== 'meteor' &&
    cast.unit === side &&
    recordTrap(combat, side, 'bolt-split')
  ) {
    for (const flank of ['left', 'right'] as const) {
      const location = {position: flank, side}
      damageGround(combat, location, Math.floor(flight / 2), cast)
      if (cast.id === 'water-ball' && occupants(duel, location).length > 0) {
        combat.fields.push({duration: 1, ...location, status: 'water'})
      }
    }
    return
  }
  const result = guardProjectile(combat, cast, flight, quick)
  if (cast.id === 'meteor') {
    blast(combat, cast, result.damage, result.intercepted)
    return
  }
  const damage = cast.unit ? damageUnit(combat, cast.unit, result.damage, cast) : 0
  if (cast.id === 'water-ball') {
    for (const slot of nearby(position)) {
      combat.fields.push({duration: 2, position: slot, side, status: 'water'})
    }
  }
  const unit = duel.summons.find((entry) => entry.id === cast.unit)
  if (
    cast.id === 'ice-bolt' &&
    damage > 0 &&
    unit &&
    unit.hp > 0 &&
    unit.attacksAt !== null &&
    !unit.delayed
  ) {
    unit.attacksAt += 1
    unit.delayed = true
    events.push({kind: 'counter', side, text: `${SPELL_NAMES[unit.spell]} 공격이 1턴 늦어집니다.`})
  }
}
