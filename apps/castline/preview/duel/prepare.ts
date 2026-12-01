import {emptyMana, otherSide, sameLocation} from './board'
import {
  baseHitHp,
  ELEMENT_NAMES,
  MAX_MANA,
  MAX_SEQUENCE,
  PHASE_NAMES,
  type Spell,
  SPELL_NAMES,
  SPELLS,
  type SpellStats,
  supportsPiercing,
  TRAP_LIMIT,
  TRAPS,
} from './catalog'
import {formula} from './formula'
import {
  ADJACENT,
  type Cast,
  type Direction,
  type Duel,
  ELEMENTS,
  type Location,
  type Mana,
  type Order,
  type Orders,
  type Phase,
  type Position,
  POSITIONS,
  type Side,
  type Size,
} from './types'

interface Prepared {
  ok: true
  casts: Cast[]
  costs: Mana
}

interface Rejected {
  ok: false
  message: string
}

type Preparation = Prepared | Rejected
type ValidCast = {ok: true; cast: Cast} | Rejected

const reject = (message: string): Rejected => ({message, ok: false})
const names = new Map(SPELLS.map((spell) => [spell.id, spell]))
const SIZES: readonly Size[] = ['small', 'medium', 'large', 'huge']
const DIRECTIONS: readonly Direction[] = ['overhead', 'diagonal']

export const findSpell = (id: string): Spell => {
  const spell = names.get(id)
  if (spell === undefined) {
    throw new Error(`알 수 없는 주문: ${id}`)
  }
  return spell
}

export function spellPhases(spell: Spell): readonly Phase[] {
  return spell.phases ?? ['main', 'followUp']
}

function validPosition(value: unknown): value is Position {
  return POSITIONS.some((position) => position === value)
}

function locate(
  duel: Duel,
  side: Side,
  value: unknown,
): {location: Location; unit: string | null} | null {
  if (value === 'self' || value === 'enemy' || value === 'wizard' || value === 'opponent') {
    const zone = value === 'self' ? side : value === 'enemy' ? otherSide(side) : value
    return {location: {position: 'center', side: zone}, unit: zone}
  }
  const found = duel.summons.find((unit) => unit.id === value && unit.hp > 0)
  return found === undefined
    ? null
    : {location: {position: found.position, side: found.side}, unit: found.id}
}

function payment(spell: Spell, wallet: Mana, cost: number): Mana | null {
  const paid = emptyMana()
  let rest = spell.element === 'mana' ? cost : 0
  const costs = spell.manaCostByElement ?? (spell.element === 'mana' ? {} : {[spell.element]: cost})
  for (const element of ELEMENTS) {
    const required = costs[element] ?? 0
    const available = Math.min(wallet[element], required)
    paid[element] = available
    rest += required - available
  }
  paid.mana = rest
  return wallet.mana < rest ? null : paid
}

interface Selection {
  unit: string | null
  location: Location
  position?: unknown
  reference?: string
}

interface SpellTarget extends Selection {
  size: Size
  direction: Direction
}

function redirectTarget(duel: Duel, side: Side, order: Order): Selection | Rejected {
  const [id, target] = order.args
  const projectile = duel.flying.find((spell) => spell.uid === id)
  if (!projectile) {
    return reject('비행 중인 투사체 ID를 지정하세요.')
  }
  const aimedAtGround = typeof target === 'object' && target !== null && 'target' in target
  const chosen = locate(duel, side, aimedAtGround ? target.target : target)
  if (!chosen || (projectile.id === 'meteor') !== aimedAtGround) {
    return reject('메테오는 착탄 칸, 볼트는 마법사나 소환수를 새 목표로 고르세요.')
  }
  return {
    ...chosen,
    position: aimedAtGround && 'position' in target ? target.position : undefined,
    reference: projectile.uid,
    unit: aimedAtGround ? chosen.location.side : chosen.unit,
  }
}

function selectLocation(duel: Duel, side: Side, spell: Spell, order: Order): Selection | Rejected {
  if (spell.id === 'wind-redirect') {
    return redirectTarget(duel, side, order)
  }
  const [first, position] = order.args
  const defaultTarget =
    spell.targets.includes('self') && !spell.targets.includes('enemy') ? 'self' : 'enemy'
  const selected = locate(duel, side, spell.id === 'arm' ? 'self' : (first ?? defaultTarget))
  if (!selected) {
    return reject('현재 전장에 있는 유효한 대상을 고르세요.')
  }
  const {location, unit} = selected
  const summon = duel.summons.find((entry) => entry.id === unit)
  const own = location.side === side
  const type = summon ? 'summon' : own ? 'self' : 'enemy'
  if (!spell.targets.includes(type)) {
    return reject('이 주문으로 지정한 대상을 선택할 수 없습니다.')
  }
  if (spell.id === 'consume' && (summon?.owner !== side || !own)) {
    return reject('컨슘은 내 구역에 있는 내 소환수에게만 사용할 수 있습니다.')
  }
  const chosen = spell.impactPositions || spell.id === 'wind-cut' ? position : undefined
  return {...selected, position: chosen}
}

function targetFor(duel: Duel, side: Side, spell: Spell, order: Order): SpellTarget | Rejected {
  const chosen = selectLocation(duel, side, spell, order)
  if ('ok' in chosen) {
    return chosen
  }
  const meteor = spell.id === 'meteor'
  const sizeName = (meteor ? order.args[3] : order.args[2]) ?? 'small'
  const size = SIZES.find((value) => value === sizeName) ?? 'small'
  if (spell.sizes && !spell.sizes.some((value) => value === sizeName)) {
    return reject('이 주문에 사용할 수 있는 크기를 고르세요.')
  }
  const directionName = meteor ? (order.args[2] ?? 'overhead') : 'overhead'
  const direction = DIRECTIONS.find((value) => value === directionName)
  if (!direction) {
    return reject('메테오 방향은 overhead 또는 diagonal입니다.')
  }
  const position =
    chosen.position ?? (spell.kind === 'summon' ? ADJACENT[0] : chosen.location.position)
  if (
    !validPosition(position) ||
    (spell.impactPositions && !spell.impactPositions.includes(position))
  ) {
    return reject('사용 가능한 칸을 고르세요.')
  }
  if (spell.id === 'wind-cut' && position !== 'left' && position !== 'right') {
    return reject('윈드 컷 방향은 left 또는 right입니다.')
  }
  return {...chosen, direction, location: {...chosen.location, position}, size}
}

function requirement(context: CastingContext, spell: Spell, target: Location): Rejected | null {
  const {duel, planned, side} = context
  if (spell.id === 'wind-interrupt' && !duel.casting.some((cast) => cast.source === target.side)) {
    return reject('상대가 시전 중일 때만 방해할 수 있습니다.')
  }
  if (spell.id === 'ice-cover' && duel.terrain[side].center?.status !== 'frozen') {
    return reject('얼음 엄폐물은 내 가운데 칸이 결빙 상태일 때만 만들 수 있습니다.')
  }
  if (
    spell.kind === 'summon' &&
    duel.summons.some((entry) => entry.hp > 0 && sameLocation(entry, target))
  ) {
    return reject('이미 소환물이 있는 칸입니다.')
  }
  if (
    spell.id === 'summon-dragon' &&
    (planned.some((cast) => cast.id === spell.id) ||
      duel.summons.some(
        (entry) => entry.owner === side && entry.spell === spell.id && entry.hp > 0,
      ))
  ) {
    return reject('드래곤은 한 마리만 유지할 수 있습니다.')
  }
  return null
}

interface CastingContext {
  duel: Duel
  side: Side
  phase: Phase
  wallet: Mana
  planned: readonly Cast[]
}

function price(spell: Spell, stats: SpellStats | undefined, hp: number, wallet: Mana) {
  const variables = {
    'caster.baseManaCap': MAX_MANA,
    'manaCostByElement.earth': spell.manaCostByElement?.earth ?? 0,
    'manaCostByElement.fire': spell.manaCostByElement?.fire ?? 0,
    'stats[size].baseDamage': stats?.baseDamage ?? 0,
    'stats[size].manaCost': stats?.manaCost ?? 0,
    'target.currentHp': hp,
  }
  const cost = formula(spell.manaCost, variables)
  return {cost, damage: -formula(baseHitHp(spell), variables), paid: payment(spell, wallet, cost)}
}

// eslint-disable-next-line complexity -- Cast construction folds explicit optional metadata into one order.
function prepareCast(context: CastingContext, order: Order, index: number): ValidCast {
  const {duel, side, phase, wallet, planned} = context
  const spell = names.get(order.id)
  if (!spell) {
    return reject(`알 수 없는 주문: ${order.id}`)
  }
  if (!spellPhases(spell).includes(phase)) {
    return reject(`${SPELL_NAMES[spell.id]}은(는) ${PHASE_NAMES[phase]}에 사용할 수 없습니다.`)
  }
  if (order.pierce === true && !supportsPiercing(spell.id)) {
    return reject('관통은 볼트와 물덩이에만 적용할 수 있습니다.')
  }
  const trap = spell.id === 'arm' ? order.args[0] : undefined
  if (
    spell.id === 'arm' &&
    (typeof trap !== 'string' ||
      !Object.hasOwn(TRAPS, trap) ||
      duel.fighters[side].traps.length + planned.filter((cast) => cast.id === 'arm').length >=
        TRAP_LIMIT)
  ) {
    return reject('설치 가능한 함정을 고르세요. 함정은 최대 5개까지 둘 수 있습니다.')
  }
  const chosen = targetFor(duel, side, spell, order)
  if ('ok' in chosen) {
    return chosen
  }
  const {location: target, unit, direction, size, reference} = chosen
  if (spell.id === 'ice-cover' && planned.some((cast) => cast.id === 'ice-cover')) {
    return reject('이번 제출에서 가운데 칸의 얼음을 이미 사용합니다.')
  }
  if (
    spell.id === 'consume' &&
    planned.some((cast) => cast.id === 'consume' && cast.unit === unit)
  ) {
    return reject('같은 소환물을 컨슘 대상으로 두 번 지정했습니다.')
  }
  const missing = requirement(context, spell, target)
  if (missing) {
    return missing
  }
  const stats = spell.stats?.[size]
  const summon = duel.summons.find((entry) => entry.id === unit)
  const {cost, paid, damage} = price(spell, stats, summon?.hp ?? 0, wallet)
  if (!paid) {
    return reject(
      `마나 부족 · ${SPELL_NAMES[spell.id]}에 ${ELEMENT_NAMES[spell.element]} 또는 무속성 마나 ${cost} 필요`,
    )
  }
  return {
    cast: {
      advanced: spell.advancedElement ?? null,
      bolt: spell.projectileType === 'bolt',
      damage,
      direction,
      element: spell.element,
      id: spell.id,
      paid,
      pierce: order.pierce === true,
      precision: (stats?.castType ?? spell.castType) === 'casting' ? 'casting' : 'instant',
      projectile: spell.delivery === 'projectile',
      reachable: spell.id !== 'meteor' || direction === 'diagonal',
      size,
      source: side,
      target,
      ...(typeof trap === 'string' ? {trap} : {}),
      uid: `${duel.turn}-${phase}-${side}-${index}`,
      unit,
      ...(reference === undefined ? {} : {reference}),
    },
    ok: true,
  }
}

function prepareOrder(
  context: CastingContext,
  casts: Cast[],
  costs: Mana,
  order: Order,
): Rejected | null {
  const {wallet} = context
  const sequence = order.parts ?? [order]
  if (
    order.parts &&
    (sequence.length < 2 ||
      sequence.length > MAX_SEQUENCE ||
      sequence.some((item) => item.parts !== undefined))
  ) {
    return reject('연속 주문에는 투사체를 2~7개까지 넣을 수 있습니다.')
  }
  const start = casts.length
  for (const item of sequence) {
    const result = prepareCast(context, item, casts.length)
    if (!result.ok) {
      return result
    }
    if (order.parts && !result.cast.projectile) {
      return reject('연속 주문에는 상대를 겨냥하는 투사체만 넣을 수 있습니다.')
    }
    if (order.parts && casts.length > start && casts[start].precision !== result.cast.precision) {
      return reject('연속 주문에는 시전 방식이 같은 투사체만 넣을 수 있습니다.')
    }
    if (order.parts) {
      result.cast.sequence = casts[start]?.uid ?? result.cast.uid
    }
    casts.push(result.cast)
    for (const element of [...ELEMENTS, 'mana'] as const) {
      const paid = result.cast.paid[element]
      costs[element] += paid
      wallet[element] -= paid
    }
  }
  const group = casts.slice(start)
  const extra = Number(order.parts !== undefined) + group.filter((cast) => cast.pierce).length
  if (wallet.mana < extra) {
    return reject(`조합에 무속성 마나 ${extra}가 더 필요합니다.`)
  }
  costs.mana += extra
  wallet.mana -= extra
  const [first] = group
  if (first) {
    first.paid.mana += extra
  }
  return null
}

export function prepare(duel: Duel, side: Side, orders: Orders): Preparation {
  const {phase} = duel
  const batch = orders === null ? [] : 'id' in orders ? [orders] : orders
  if (phase === 'ended' || batch.length === 0) {
    return {casts: [], costs: emptyMana(), ok: true}
  }
  if (phase === 'react' && duel.casting.some((cast) => cast.source === side)) {
    return reject('캐스팅 중인 마법사는 찰나 시전을 할 수 없습니다.')
  }
  const casts: Cast[] = []
  const costs = emptyMana()
  const context = {duel, phase, planned: casts, side, wallet: {...duel.fighters[side].mana}}
  for (const [index, order] of batch.entries()) {
    const error = prepareOrder(context, casts, costs, order)
    if (error) {
      return batch.length === 1 ? error : reject(`${index + 1}번째 주문 · ${error.message}`)
    }
  }
  return {casts, costs, ok: true}
}
