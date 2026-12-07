/* eslint-disable no-magic-numbers -- Timings belong to the authored preview scenarios. */
import magic from '../docs/magic.json' with {type: 'json'}
import {slotNames} from './layout.mjs'

const {spells, groundReactions} = magic
const byId = (id) => spells.find((spell) => spell.id === id)
const fireDamage = -byId('fire-bolt').onHitEffects.any[0].effects[0].hp
const waterHit = byId('water-ball').onHitEffects.any
const waterDamage = -waterHit[0].effects[0].hp
const wetTurns = waterHit[1].effects[0].duration
const steam = groundReactions.find(
  ({inputs}) => inputs.includes('water') && inputs.includes('fire'),
).result
const lightning = byId('chain-lightning')

const positionNames = {
  back: '뒤',
  center: '가운데',
  front: '앞',
  left: '왼쪽',
  right: '오른쪽',
}

function shieldFor(damage, hp, contact) {
  const absorbed = Math.min(damage, hp)
  return {absorbed, contact, hp, remaining: hp - absorbed, start: contact - 0.28}
}

function bolt(release, hp) {
  const hit = release + 1.24
  const contact = release + 0.99
  const shield = hp ? shieldFor(fireDamage, hp, contact) : null
  const damage = fireDamage - (shield?.absorbed ?? 0)
  const end = shield?.contact ?? hit
  const beats = [
    [release - 0.58, '메인 시전', '불씨가 봉 끝으로 모입니다.'],
    [release, '발사', '불 볼트 · 가운데를 향해 비행'],
    [release + 0.3, '찰나 시전', '투사체 궤도 공개'],
  ]
  if (shield) {
    beats.push([contact, '막기', `방벽 ${shield.absorbed} 흡수 · 남은 HP ${shield.remaining}`])
  }
  if (damage) {
    beats.push([hit, '명중', `가운데 대상 피해 ${damage}`])
  }
  return {
    beats,
    damage,
    duration: (damage ? hit : end) + 0.72,
    element: 'fire',
    end,
    hit,
    kind: 'bolt',
    release,
    shield,
  }
}

function meteor(timing, direction, mode) {
  const spell = byId('meteor')
  const size = direction === 'overhead' || mode === 'cancel' ? 'large' : 'small'
  const {baseDamage, castType, groundEffectBonusTurns} = spell.stats[size]
  const motion = castType === 'casting' ? 'meteor' : 'instant'
  const {chargeStart, hold, release} = timing[motion]
  const cueStart = chargeStart ?? release - 0.82
  const cancel = mode === 'cancel' ? hold + 0.43 : null
  const hit = release + (direction === 'overhead' ? 1.05 : 1.38)
  const shield = mode === 'block' ? shieldFor(baseDamage, 1, hit - 0.29) : null
  const cells = spell.onHitEffects[`center-${direction}`].map(({effects, target}) => ({
    slot: target.split('.')[1].replace('Ground', ''),
    turns: effects[0].duration + groundEffectBonusTurns,
    type: 'burning',
  }))
  const damage = baseDamage - (shield?.absorbed ?? 0)
  const beats = [
    [
      cueStart,
      castType === 'casting' ? '캐스팅 중' : '메인 시전',
      `불 · ${size === 'large' ? '큼' : '작음'} · ${direction === 'overhead' ? '머리 위' : '비스듬히'} · 가운데`,
    ],
  ]

  if (cancel) {
    beats.push([cancel, '시전 방해', '메테오 취소 · 피해와 화염 없음'])
  } else {
    beats.push([
      release,
      castType === 'casting' ? '캐스팅 완료' : '찰나 시전',
      direction === 'overhead' ? '수직 낙하 · 찰나 막기 불가' : '비스듬히 낙하 · 찰나 막기 가능',
    ])
    if (shield) {
      beats.push([shield.contact, '직격 흡수', '방벽이 직격을 막았습니다.'])
    }
    beats.push([hit, '착탄', `가운데 피해 ${damage} · 화염 ${cells.length}칸`])
    beats.push([
      hit + 0.72,
      '대지 화염',
      cells.map(({slot, turns}) => `${positionNames[slot]} ${turns}턴`).join(' · '),
    ])
  }
  return {
    beats,
    cancel,
    castType,
    cells,
    chargeStart,
    cueStart,
    damage,
    direction,
    duration: cancel ? release + 0.62 : hit + 1.34,
    element: 'fire',
    end: shield?.contact ?? hit,
    hit,
    kind: 'meteor',
    motion,
    release,
    shield,
    size,
  }
}

function water(release, reacts) {
  const hit = release + 1.06
  const cells = slotNames.map((slot) =>
    reacts && slot === 'center'
      ? {slot, turns: steam.duration, type: steam.status}
      : {slot, turns: wetTurns, type: 'water'},
  )
  return {
    beats: [
      [
        release - 0.58,
        '메인 시전',
        reacts ? '가운데에 남아 있는 불과 물이 만납니다.' : '물방울이 봉 끝에서 응축됩니다.',
      ],
      [release, '발사', '워터볼 · 가운데를 향해 비행'],
      [
        hit,
        reacts ? '지형 반응' : '명중',
        reacts ? '가운데 불이 꺼지고 수증기로 바뀝니다.' : `가운데 피해 ${waterDamage} · 물 5칸`,
      ],
      [
        hit + 0.65,
        '장판 유지',
        reacts ? '수증기 1턴 · 주변 물 2턴' : `물 5칸 · 각각 ${wetTurns}턴`,
      ],
    ],
    cells,
    damage: waterDamage,
    duration: hit + 1.42,
    element: 'water',
    end: hit,
    hit,
    initialCells: reacts ? [{slot: 'center', turns: 1, type: 'burning'}] : [],
    kind: 'bolt',
    release,
  }
}

function chain({chargeStart, release}) {
  const [primary, secondary] = lightning.onCastEffects.any
  const damage = -primary.effects[0].hp
  const jumpDamage = -secondary.effects[0].hp
  const [jumpSlot] = secondary.positionPriority
  const hit = release + 0.12
  const jump = hit + 0.19
  return {
    beats: [
      [chargeStart, '캐스팅 중', '물에 서 있는 앞칸 소환수까지 닿을 수 있습니다.'],
      [release, '캐스팅 완료', '연쇄 번개 발동'],
      [hit, '번개 명중', `가운데 피해 ${damage}`],
      [jump, '연쇄 번개', `${positionNames[jumpSlot]}칸의 물을 따라 소환수에 피해 ${jumpDamage}`],
    ],
    castType: lightning.castType,
    chargeStart,
    damage,
    duration: jump + 0.99,
    element: 'lightning',
    hit,
    initialCells: slotNames.map((slot) => ({slot, turns: 1, type: 'water'})),
    jump,
    jumpSlot,
    kind: 'chain',
    release,
  }
}

export function createScenarios(timing) {
  const {release} = timing.instant
  return {
    'bolt-block': bolt(release, fireDamage),
    'bolt-break': bolt(release, fireDamage - 1),
    'bolt-hit': bolt(release, 0),
    lightning: chain(timing.casting),
    'meteor-block': meteor(timing, 'diagonal', 'block'),
    'meteor-cancel': meteor(timing, 'overhead', 'cancel'),
    'meteor-overhead': meteor(timing, 'overhead'),
    steam: water(release, true),
    'water-ball': water(release, false),
  }
}

export function activeCells(scenario, time) {
  return !scenario.cancel && time >= scenario.hit && scenario.cells
    ? scenario.cells
    : (scenario.initialCells ?? [])
}
