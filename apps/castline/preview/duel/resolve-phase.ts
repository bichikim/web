/* eslint-disable no-magic-numbers -- Damage, recovery and trap counts follow the duel rules. */
import {
  canBlockProjectile,
  describeMana,
  emptyMana,
  nearby,
  occupants,
  otherSide,
  sameLocation,
  sideName,
} from './board'
import {ELEMENT_NAMES, LAST_TURN, MAX_HP, MAX_MANA, POS_NAMES, SPELL_NAMES} from './catalog'
import {
  addSummon,
  type Combat,
  damageGround,
  damageUnit,
  grounded,
  heal,
  killSummons,
  landProjectile,
  recordMatchingTraps,
  recordTrap,
} from './combat'
import {applyGround} from './ground'
import {findSpell, prepare} from './prepare'
import {applyDirect, support} from './spells'
import {
  ADJACENT,
  type BattleEvent,
  type Cast,
  type Duel,
  ELEMENTS,
  type Fighter,
  type Orders,
  type PhaseResult,
  POSITIONS,
  type Side,
  SIDES,
} from './types'

const MANA_KEYS = ['mana', ...ELEMENTS] as const
const initialFighter = (id: Side): Fighter => ({
  airborne: 0,
  barrier: 0,
  barrierUntil: 0,
  burn: 0,
  burnFrom: 0,
  cover: 0,
  coverUntil: 0,
  guard: 0,
  harmony: false,
  hp: MAX_HP,
  id,
  lastAction: null,
  mana: {...emptyMana(), mana: MAX_MANA},
  overflowUntil: 0,
  quickGuard: 0,
  traps: [],
  ward: 0,
  wardUsed: false,
})

export function createDuel(): Duel {
  return {
    casting: [],
    fighters: {opponent: initialFighter('opponent'), wizard: initialFighter('wizard')},
    flying: [],
    phase: 'main',
    serial: 0,
    summons: [],
    terrain: {opponent: {}, wizard: {}},
    turn: 1,
    winner: null,
  }
}

function updateOutcome(combat: Combat, compareHealth = false): boolean {
  const {duel, events} = combat
  const {wizard, opponent} = duel.fighters
  if (wizard.hp > 0 && opponent.hp > 0 && !compareHealth) {
    return false
  }
  duel.winner = wizard.hp === opponent.hp ? 'draw' : wizard.hp > opponent.hp ? 'wizard' : 'opponent'
  duel.phase = 'ended'
  const name = duel.winner === 'draw' ? '무승부' : `${sideName(duel.winner)} 승리`
  events.push({kind: 'result', text: `${name} · 청록 HP ${wizard.hp} / 주황 HP ${opponent.hp}`})
  return true
}

function notify(combat: Combat, cast: Cast, line: string, cue?: BattleEvent['motion']): void {
  combat.events.push({
    cast,
    kind: cue === 'cancel' ? 'counter' : 'cast',
    ...(cue === undefined ? {} : {motion: cue}),
    side: cast.source,
    spell: cast.id,
    target: cast.target,
    text: `${sideName(cast.source)} · ${line}`,
  })
}

function tickStateTraps(combat: Combat): void {
  const {duel} = combat
  for (const side of SIDES) {
    const self = duel.fighters[side]
    const enemy = duel.fighters[otherSide(side)]
    for (const trap of self.traps.slice()) {
      switch (trap.id) {
        case 'elemental-harmony': {
          const harmonized = (['fire', 'water', 'wind', 'earth'] as const).every(
            (element) => self.mana[element] >= 1,
          )
          if (harmonized && recordTrap(combat, side, trap)) {
            self.harmony = true
          }
          break
        }
        case 'exploit-weak':
          if (enemy.mana.mana === 0 && enemy.hp < MAX_HP && recordTrap(combat, side, trap)) {
            damageUnit(combat, enemy.id, 2)
            heal(combat, side, 2)
          }
          break
        case '666': {
          const sixes = [enemy.hp, ...Object.values(enemy.mana)].filter(
            (value) => value === 6,
          ).length
          if (sixes >= 3 && recordTrap(combat, side, trap)) {
            damageUnit(combat, enemy.id, 6)
          }
          break
        }
      }
    }
  }
}

function settleGround(combat: Combat): void {
  applyGround(combat.duel, combat.fields, combat.events, (location, amount) =>
    damageGround(combat, location, amount),
  )
}

function settle(combat: Combat): boolean {
  settleGround(combat)
  killSummons(combat)
  if (updateOutcome(combat)) {
    return true
  }
  tickStateTraps(combat)
  return updateOutcome(combat)
}

function launch(combat: Combat, cast: Cast): void {
  if (cast.bolt) {
    cast.airborneBonus =
      combat.duel.fighters[cast.source].airborne > 0
        ? Math.round(cast.damage * 1.3) - cast.damage
        : 0
  }
  const from = sideName(cast.source)
  const to = sideName(cast.target.side)
  const position = POS_NAMES[cast.target.position]
  combat.events.push({
    cast,
    kind: 'launch',
    side: cast.source,
    spell: cast.id,
    target: cast.target,
    text: `${from} · ${SPELL_NAMES[cast.id]} 발사 → ${to} ${position}`,
  })
}

function trapBolt(source: Side, index: number): Cast {
  return {
    advanced: null,
    bolt: true,
    damage: 3,
    direction: 'overhead',
    element: 'fire',
    id: 'fire-bolt',
    paid: emptyMana(),
    pierce: false,
    precision: 'instant',
    projectile: true,
    reachable: true,
    size: 'small',
    source,
    target: {position: 'center', side: otherSide(source)},
    trapCopy: true,
    uid: `trap-${source}-${index}`,
    unit: otherSide(source),
  }
}

const castGroupPriority = ([first]: Cast[]) => Number(first.target.side !== first.source)

function resolveInstants(combat: Combat, casts: Cast[]): void {
  const {duel} = combat
  const firstLaunch = duel.flying.length
  const groups = Map.groupBy(casts, (cast) => cast.sequence ?? cast.uid)
  const ordered = [...groups.values()]
    .toSorted((first, second) => castGroupPriority(first) - castGroupPriority(second))
    .flat()
  for (const cast of ordered) {
    const spell = findSpell(cast.id)
    if (spell.kind === 'summon') {
      if (!addSummon(combat, cast)) {
        for (const key of MANA_KEYS) {
          duel.fighters[cast.source].mana[key] += cast.paid[key]
        }
        combat.events.push({
          kind: 'counter',
          side: cast.source,
          text: '같은 칸에 다른 소환물이 먼저 배치되어 마나를 돌려받았습니다.',
        })
      }
    } else if (cast.precision === 'casting') {
      duel.casting.push(cast)
      notify(combat, cast, `${SPELL_NAMES[cast.id]} 캐스팅 시작`, 'channel')
    } else if (cast.projectile) {
      duel.flying.push(cast)
      launch(combat, cast)
    } else {
      applyDirect(combat, cast)
    }
  }
  duel.flying.push(...launchVolleyCopies(combat, duel.flying.slice(firstLaunch)))
}

function spendMana(combat: Combat, side: Side, costs: Fighter['mana']): void {
  const {duel, events} = combat
  const fighter = duel.fighters[side]
  const payment = describeMana(costs, ELEMENT_NAMES)
  if (payment) {
    if (
      fighter.mana.mana >= MAX_MANA * 2 &&
      recordMatchingTraps(combat, side, 'overflowing-mana') > 0
    ) {
      for (const position of ADJACENT) {
        addSummon(combat, {
          ...trapBolt(side, duel.serial),
          element: 'mana',
          id: 'mana-spirit',
          size: 'medium',
          target: {position, side},
        })
      }
    }
    for (const key of MANA_KEYS) {
      fighter.mana[key] -= costs[key]
    }
    events.push({kind: 'mana', side, text: `${sideName(side)} · 마나 지출 ${payment}`})
  }
}

function refund(combat: Combat, cast: Cast): void {
  const activated = recordMatchingTraps(combat, cast.source, 'own-main-canceled')
  if (activated === 0) {
    return
  }
  const {duel, events} = combat
  const fighter = duel.fighters[cast.source]
  for (const key of MANA_KEYS) {
    fighter.mana[key] += cast.paid[key] * activated
  }
  const extra =
    activated * Math.floor(Object.values(cast.paid).reduce((sum, amount) => sum + amount, 0) / 2)
  fighter.mana.mana += extra
  if (fighter.mana.mana > MAX_MANA) {
    fighter.overflowUntil = duel.turn + 1
  }
  events.push({
    kind: 'mana',
    side: cast.source,
    text: `${sideName(cast.source)} · 시전 비용 환급 + 무속성 ${extra}`,
  })
}

function projectileTargetName(duel: Duel, {target, unit}: Pick<Cast, 'target' | 'unit'>): string {
  const location = `${sideName(target.side)} ${POS_NAMES[target.position]}`
  const summon = duel.summons.find(({id}) => id === unit)
  return summon ? `${location} ${SPELL_NAMES[summon.spell]} (${summon.id})` : location
}

function resolveRedirect(combat: Combat, cast: Cast, casts: readonly Cast[]): void {
  const attempts = casts.filter((attempt) => attempt.reference === cast.reference)
  if (attempts[0] !== cast) {
    return
  }
  const {duel, events} = combat
  const flight = duel.flying.find(({uid}) => uid === cast.reference)
  if (!flight) {
    return
  }
  const previous = projectileTargetName(duel, flight)
  const agrees = attempts.every(
    (attempt) => attempt.unit === cast.unit && sameLocation(attempt.target, cast.target),
  )
  const changed = flight.unit !== cast.unit || !sameLocation(flight.target, cast.target)
  let outcome = `궤도 변경 충돌 · ${previous} 유지`
  if (agrees) {
    const destination = projectileTargetName(duel, cast)
    outcome = changed ? `궤도 변경 · ${previous} → ${destination}` : `궤도 유지 · ${previous}`
    flight.target = cast.target
    flight.unit = cast.unit
  }
  const actors = [...new Set(attempts.map(({source}) => sideName(source)))].join('·')
  events.push({
    cast,
    kind: 'counter',
    side: cast.source,
    text: `${actors} · ${SPELL_NAMES[flight.id]} (${flight.uid}) ${outcome}`,
  })
}

function resolveCounters(combat: Combat, casts: Cast[]): void {
  const {duel} = combat
  for (const cast of casts) {
    if (cast.id === 'wind-interrupt') {
      const canceled = duel.casting.filter((copy) => copy.source === cast.target.side)
      duel.casting = duel.casting.filter((copy) => copy.source !== cast.target.side)
      for (const copy of canceled) {
        notify(combat, copy, `${SPELL_NAMES[copy.id]} 취소 · 상대 시전 방해`, 'cancel')
        refund(combat, copy)
      }
    } else if (cast.id === 'wind-redirect') {
      resolveRedirect(combat, cast, casts)
    } else {
      support(combat, cast)
    }
  }
}

function launchVolleyCopies(combat: Combat, casts: Cast[]): Cast[] {
  const additions: Cast[] = []
  for (const side of SIDES) {
    const bolts = casts.filter((cast) => cast.source === side && cast.bolt && !cast.trapCopy)
    const last = bolts.at(-1)
    if (bolts.length === 7 && last) {
      const copies = 2 * recordMatchingTraps(combat, side, 'sevenfold-volley')
      for (let index = 1; index <= copies; index += 1) {
        const copy = {...last, trapCopy: true, uid: `${last.uid}-${index}`}
        additions.push(copy)
        launch(combat, copy)
      }
    }
  }
  return additions
}

function impactBatch(combat: Combat, flights: Cast[], quick: boolean): void {
  const {duel} = combat
  for (const cast of flights) {
    if (cast.source !== cast.target.side && canBlockProjectile(cast)) {
      const defender = duel.fighters[cast.target.side]
      defender.guard += 3 * recordMatchingTraps(combat, defender.id, 'enemy-projectile')
    }
    combat.events.push({
      cast,
      kind: 'impact',
      side: cast.target.side,
      spell: cast.id,
      target: cast.target,
      text: `${SPELL_NAMES[cast.id]} 도착 · ${sideName(cast.target.side)} ${POS_NAMES[cast.target.position]}`,
    })
    landProjectile(combat, cast, quick)
  }
}

function impacts(combat: Combat, flights: Cast[], quick: boolean): void {
  const batches: Cast[][] = [[]]
  const sequences = Map.groupBy(flights, (cast) =>
    cast.trapCopy ? null : (cast.sequence ?? cast.uid),
  )
  const copies = sequences.get(null) ?? []
  sequences.delete(null)
  for (const sequence of sequences.values()) {
    for (const [index, cast] of sequence.entries()) {
      const batch = (batches[index] ??= [])
      batch.push(cast)
    }
  }
  batches.at(-1)?.push(...copies)
  for (const [index, batch] of batches.entries()) {
    if (index > 0) {
      settleGround(combat)
    }
    impactBatch(combat, batch, quick)
  }
}

function resolveReactions(combat: Combat, casts: Cast[]): void {
  const {duel} = combat
  resolveCounters(combat, casts)
  const flying = duel.flying.splice(0)
  impacts(combat, flying, true)
  if (settle(combat)) {
    return
  }
  const completed = duel.casting.splice(0)
  const delivered: Cast[] = []
  for (const cast of completed) {
    notify(combat, cast, `${SPELL_NAMES[cast.id]} 캐스팅 완료`, 'release')
    if (cast.projectile) {
      launch(combat, cast)
      delivered.push(cast)
    } else {
      applyDirect(combat, cast)
    }
  }
  delivered.push(...launchVolleyCopies(combat, delivered))
  impacts(combat, delivered, false)
  if (!settle(combat)) {
    duel.phase = 'followUp'
  }
}

function expire(duel: Duel): void {
  for (const side of SIDES) {
    const fighter = duel.fighters[side]
    fighter.airborne = Math.max(0, fighter.airborne - 1)
    fighter.guard = 0
    fighter.harmony = false
    fighter.quickGuard = 0
    fighter.ward = Math.max(0, fighter.ward - 1)
    fighter.wardUsed = false
    fighter.traps = fighter.traps.filter((trap) => trap.through > duel.turn)
    if (fighter.coverUntil <= duel.turn) {
      fighter.cover = 0
    }
    if (fighter.barrierUntil <= duel.turn) {
      fighter.barrier = 0
    }
    for (const position of POSITIONS) {
      const field = duel.terrain[side][position]
      if (field) {
        field.duration -= 1
        if (field.duration <= 0) {
          delete duel.terrain[side][position]
        }
      }
    }
  }
}

function groundEnd(combat: Combat): void {
  const {duel} = combat
  for (const side of SIDES) {
    const fighter = duel.fighters[side]
    let fire = 0
    for (const position of POSITIONS) {
      const ground = duel.terrain[side][position]
      const location = {position, side}
      switch (ground?.status) {
        case 'burning':
          fire += 1
          for (const occupant of occupants(duel, location).filter((id) => id !== side)) {
            damageUnit(combat, occupant, 1)
          }
          break
        case 'lava':
          for (const occupant of occupants(duel, location).filter((id) => grounded(duel, id))) {
            damageUnit(combat, occupant, 2)
          }
          break
        case 'dark-liquid':
          damageGround(combat, location, 1)
          break
        case 'holy-water':
          if (position === 'center') {
            heal(combat, side, 1)
          }
          for (const unit of duel.summons.filter(
            (entry) => entry.side === side && entry.position === position && entry.hp > 0,
          )) {
            unit.hp = Math.min(unit.maxHp, unit.hp + 1)
          }
          break
      }
    }
    if (fire > 0) {
      combat.events.push({
        kind: 'terrain',
        side,
        text: `${sideName(side)} · 턴 종료 화염 ${fire}칸`,
      })
      damageUnit(combat, side, fire)
    }
    if (fighter.burn > 0 && fighter.burnFrom <= duel.turn) {
      fighter.burn -= 1
      damageUnit(combat, side, 1)
    }
  }
}

function finishTurn(combat: Combat): void {
  const {duel, events} = combat
  groundEnd(combat)
  killSummons(combat)
  if (updateOutcome(combat)) {
    return
  }
  const dragons = duel.summons.filter(
    (summon) => summon.attacksAt !== null && summon.attacksAt <= duel.turn,
  )
  for (const summon of dragons) {
    const {owner} = summon
    const target = otherSide(owner)
    events.push({
      kind: 'cast',
      side: owner,
      spell: 'summon-dragon',
      text: `${sideName(owner)} · 드래곤 브레스`,
    })
    damageUnit(combat, target, summon.attack)
    summon.hp = 0
  }
  if (settle(combat) || (duel.turn >= LAST_TURN && updateOutcome(combat, true))) {
    return
  }
  for (const side of SIDES) {
    const fighter = duel.fighters[side]
    const before = fighter.mana.mana
    if (before < MAX_MANA) {
      fighter.mana.mana = MAX_MANA
      events.push({
        kind: 'mana',
        side,
        text: `${sideName(side)} · 턴 종료 마나 ${before} → ${fighter.mana.mana}`,
      })
    }
  }
  expire(duel)
  duel.turn += 1
  for (const [side, amount] of combat.preparedBarriers) {
    duel.fighters[side].barrier = amount
    duel.fighters[side].barrierUntil = duel.turn
  }
  duel.phase = 'main'
  settle(combat)
}

function resolveMain(combat: Combat, casts: Cast[]): void {
  const {duel} = combat
  for (const side of SIDES) {
    const fighter = duel.fighters[side]
    const action = casts.find((cast) => cast.source === side)
    fighter.lastAction = action?.projectile ? 'projectile' : (action?.id ?? null)
    if (fighter.overflowUntil === duel.turn) {
      fighter.mana.mana = Math.min(fighter.mana.mana, MAX_MANA)
      fighter.overflowUntil = 0
    }
  }
  resolveInstants(combat, casts)
  if (!settle(combat)) {
    duel.phase = duel.flying.length || duel.casting.length ? 'react' : 'followUp'
  }
}

export function resolvePhase(duelState: Duel, player: Orders, opponent: Orders): PhaseResult {
  if (duelState.phase === 'ended') {
    return {message: '결투가 끝났습니다. 새 결투를 시작하세요.', ok: false}
  }
  const wizard = prepare(duelState, 'wizard', player)
  if (!wizard.ok) {
    return wizard
  }
  const enemy = prepare(duelState, 'opponent', opponent)
  const duel = structuredClone(duelState)
  const combat: Combat = {duel, events: [], fields: [], preparedBarriers: new Map()}
  spendMana(combat, 'wizard', wizard.costs)
  if (enemy.ok) {
    spendMana(combat, 'opponent', enemy.costs)
  }

  const casts = [...wizard.casts, ...(enemy.ok ? enemy.casts : [])]
  for (const side of SIDES) {
    const actions = casts.filter((cast) => cast.source === side)
    if (actions.length === 0) {
      combat.events.push({kind: 'phase', side, text: `${sideName(side)} · 통과`})
    }
    for (const cast of actions) {
      const label = SPELL_NAMES[cast.id]
      notify(combat, cast, label ?? cast.id)
    }
  }
  if (duel.phase === 'main') {
    resolveMain(combat, casts)
  } else if (duel.phase === 'react') {
    resolveReactions(combat, casts)
  } else {
    resolveInstants(combat, casts)
    if (!settle(combat)) {
      finishTurn(combat)
    }
  }
  return {duel, events: combat.events, ok: true}
}
