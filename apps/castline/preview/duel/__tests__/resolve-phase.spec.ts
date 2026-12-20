import {describe, expect, it} from 'vitest'
import {MAX_MANA} from '../catalog'
import {createDuel, resolvePhase} from '../resolve-phase'
import {type Duel, type Order, type Orders} from '../types'

const cast = (id: string, ...args: unknown[]): Order => ({args, id})

function step(duel: Duel, wizard: Orders = null, opponent: Orders = null): Duel {
  const result = resolvePhase(duel, wizard, opponent)
  if (!result.ok) {
    throw new Error(result.message)
  }
  return result.duel
}

describe('resolvePhase', () => {
  it('should record only actual HP lost and omit ongoing damage after defeat', () => {
    const duel = createDuel()
    duel.phase = 'followUp'
    duel.fighters.opponent.hp = 2
    duel.fighters.opponent.burn = 1
    duel.fighters.opponent.burnFrom = 1
    duel.terrain.opponent.front = {duration: 1, status: 'burning'}
    duel.terrain.opponent.left = {duration: 1, status: 'burning'}
    duel.terrain.opponent.right = {duration: 1, status: 'burning'}
    const result = resolvePhase(duel, null, null)
    if (!result.ok) {
      throw new Error(result.message)
    }
    const impacts = result.events.filter((event) => event.kind === 'impact')
    expect(impacts.map(({amount, text}) => ({amount, text}))).toEqual([
      {amount: 2, text: '주황 피해 2 · HP 2 → 0'},
    ])
    expect(result.duel.winner).toBe('wizard')
  })

  it('should publish a projectile before the opponent can absorb its damage', () => {
    const initial = createDuel()
    const main = step(initial, cast('fire-bolt', 'enemy'))
    expect(initial.fighters.wizard.mana.mana).toBe(MAX_MANA)
    expect(initial.fighters.opponent.mana.mana).toBe(MAX_MANA)
    expect(main.phase).toBe('react')
    expect(main.fighters.opponent.hp).toBe(18)
    expect(main.flying[0]?.id).toBe('fire-bolt')
    const react = step(main, null, cast('quick-guard'))
    expect(react.fighters.opponent.hp).toBe(18)
    expect(react.phase).toBe('followUp')
  })

  it('should refill neutral mana when the follow-up ends and carry elemental mana into the next turn', () => {
    const initial = createDuel()
    initial.fighters.wizard.mana.water = 2
    const bolt = cast('fire-bolt', 'enemy')
    const main = step(initial, [bolt, bolt, bolt], bolt)
    expect(main.fighters.wizard.mana.mana).toBe(2)

    const reaction = step(main, cast('quick-guard'))
    expect(reaction.phase).toBe('followUp')
    expect(reaction.fighters.wizard.mana.mana).toBe(0)

    const next = step(reaction)
    expect(next).toMatchObject({phase: 'main', turn: 2})
    expect(next.fighters.wizard.mana).toMatchObject({mana: MAX_MANA, water: 2})
    expect(next.fighters.opponent.mana.mana).toBe(MAX_MANA)
  })

  it('should cancel casting before meteor damage or fire is applied', () => {
    const initial = createDuel()
    initial.fighters.wizard.mana.mana = 5
    const main = step(initial, cast('meteor', 'enemy', 'center', 'overhead', 'large'))
    const react = step(main, null, cast('wind-interrupt', 'enemy'))
    expect(react.fighters.opponent.hp).toBe(18)
    expect(react.terrain.opponent).toEqual({})
    expect(react.fighters.wizard.mana.mana).toBe(0)
  })

  it('should give a draw when the same wave knocks out both wizards', () => {
    const initial = createDuel()
    initial.fighters.wizard.hp = 2
    initial.fighters.opponent.hp = 2
    const main = step(initial, cast('fire-bolt', 'enemy'), cast('fire-bolt', 'enemy'))
    expect(step(main).winner).toBe('draw')
  })

  it('should settle simultaneous lethal trap damage before trap healing', () => {
    const duel = createDuel()
    duel.phase = 'followUp'
    for (const fighter of Object.values(duel.fighters)) {
      fighter.hp = 2
      fighter.mana.mana = 0
      fighter.traps.push({from: 1, id: 'exploit-weak', through: 2})
    }

    const next = step(duel)
    expect(next.fighters.wizard.hp).toBe(0)
    expect(next.fighters.opponent.hp).toBe(0)
    expect(next.winner).toBe('draw')
  })

  it('should recheck a caster’s next state trap after the first changes its target HP', () => {
    const duel = createDuel()
    duel.phase = 'followUp'
    const {opponent, wizard} = duel.fighters
    opponent.hp = 6
    opponent.mana.fire = 6
    opponent.mana.water = 6
    wizard.traps.push({from: 1, id: '666', through: 2}, {from: 1, id: '666', through: 2})

    const next = step(duel)
    expect(next.winner).toBe('wizard')
    expect(next.fighters.wizard.traps).toHaveLength(1)
  })

  it('should wait for a legal follow-up after an invalid attack', () => {
    const following = step(createDuel())
    expect(following.phase).toBe('followUp')
    expect(resolvePhase(following, cast('fire-bolt', 'enemy'), null).ok).toBe(false)
    expect(step(following).turn).toBe(2)
  })

  it.each(
    [
      ['fire-bolt', 'fire-bolt', 'fire-bolt', 'fire-bolt'],
      ['fire-bolt', 'stone-bont', 'stone-bont'],
    ].map((spells) => ({spells})),
  )('should let matching mana fully block a volley of $spells', ({spells}) => {
    const initial = createDuel()
    const main = step(
      initial,
      spells.map((spell) => cast(spell, 'enemy')),
    )
    expect(main.fighters.wizard.mana.mana).toBe(0)
    expect(main.flying.map(({uid}) => uid)).toEqual(
      spells.map((_, index) => `1-main-wizard-${index}`),
    )
    expect(step(main).fighters.opponent.hp).toBe(10)
    const guard = cast('quick-guard')
    const reaction = step(main, null, [guard, guard, guard, guard])
    expect(reaction.fighters.opponent).toMatchObject({hp: 18, mana: {mana: 0}})
  })

  it('should leave the phase untouched when the submitted orders exceed available mana', () => {
    const initial = createDuel()
    const bolt = cast('fire-bolt', 'enemy')
    expect(resolvePhase(initial, [bolt, bolt, bolt, bolt, bolt], null)).toMatchObject({
      message: expect.stringContaining('5번째 주문'),
      ok: false,
    })
    expect(initial.fighters.wizard.mana.mana).toBe(MAX_MANA)
    expect(initial.flying).toHaveLength(0)
  })

  it('should resolve two legal follow-up summons in different spaces', () => {
    const followUp = step(createDuel())
    const spells = [cast('mana-spirit', 'self', 'left'), cast('mana-spirit', 'self', 'right')]
    expect(resolvePhase(followUp, spells, null)).toMatchObject({
      duel: {summons: [{position: 'left'}, {position: 'right'}], turn: 2},
      ok: true,
    })
  })
})

describe('field and mana interactions', () => {
  it.each(['dark-smoke', 'steam'] as const)(
    'should let meteor through %s while the bolt misses',
    (status) => {
      const initial = createDuel()
      initial.terrain.opponent.center = {duration: 1, status}
      const main = step(initial, [
        cast('meteor', 'enemy', 'center', 'overhead', 'small'),
        cast('fire-bolt', 'enemy'),
      ])
      const reaction = resolvePhase(main, null, null)
      if (!reaction.ok) {
        throw new Error(reaction.message)
      }
      expect(reaction.duel.fighters.opponent.hp).toBe(17)
      expect(reaction.events.find((event) => event.kind === 'counter')?.cast?.id).toBe('fire-bolt')
    },
  )

  it('should identify each side when both water balls change the same tiles', () => {
    const waterBall = cast('water-ball', 'enemy')
    const main = step(createDuel(), waterBall, waterBall)
    const reaction = resolvePhase(main, null, null)
    if (!reaction.ok) {
      throw new Error(reaction.message)
    }
    const terrain = reaction.events.filter(({kind}) => kind === 'terrain')
    expect(terrain).toHaveLength(8)
    expect(
      terrain.filter(({target}) => target?.position === 'front').map(({text}) => text),
    ).toEqual(['주황 앞 칸 · 물 2턴', '청록 앞 칸 · 물 2턴'])
  })

  it('should explain combined flight damage bonuses before applying a guard', () => {
    const initial = createDuel()
    initial.fighters.wizard.airborne = 1
    initial.terrain.wizard.front = {duration: 2, status: 'burning'}
    initial.terrain.opponent.front = {duration: 2, status: 'burning'}
    const main = step(initial, cast('fire-bolt', 'enemy'))
    const reaction = resolvePhase(main, null, cast('quick-guard'))
    if (!reaction.ok) {
      throw new Error(reaction.message)
    }
    expect(reaction.events.map(({text}) => text)).toEqual(
      expect.arrayContaining([
        '청록 불 볼트 · 공중 +1 · 화염 지형 +1 · 피해 2 → 4',
        '주황 피해 2 · HP 18 → 16',
      ]),
    )
    expect(reaction.duel.fighters.opponent.hp).toBe(16)
  })

  it('should spend a large front summon and pass excess meteor damage onward', () => {
    const initial = createDuel()
    initial.fighters.wizard.mana.mana = 5
    const main = step(
      initial,
      cast('meteor', 'enemy', 'center', 'diagonal', 'large'),
      cast('summon-boulder', 'self', 'front'),
    )
    const hit = step(main)
    expect(hit.fighters.opponent.hp).toBe(17)
    expect(hit.summons).toHaveLength(0)
    expect(hit.terrain.opponent.back).toEqual({duration: 4, status: 'burning'})
  })

  it('should land an overhead meteor beyond the front summon and apply splash separately', () => {
    const initial = createDuel()
    initial.fighters.wizard.mana.mana = 5
    const main = step(
      initial,
      cast('meteor', 'enemy', 'center', 'overhead', 'large'),
      cast('summon-boulder', 'self', 'front'),
    )
    const hit = step(main, null, cast('quick-guard'))
    expect(hit.fighters.opponent.hp).toBe(13)
    expect(hit.summons).toHaveLength(0)
    expect(Object.keys(hit.terrain.opponent)).toHaveLength(4)
    const end = step(hit)
    expect(end.fighters.opponent.hp).toBe(9)
    expect(end.terrain.opponent.front?.duration).toBe(2)
  })

  it.each(['left', 'right'] as const)(
    'should skip the burning center when a bolt targets the %s tile',
    (flank) => {
      const summoned = step(createDuel(), null, cast('summon-boulder', 'self', flank))
      const duel = step(summoned)
      const [target] = duel.summons
      const castAtFlank = cast('fire-bolt', target.id)
      duel.terrain.opponent.center = {duration: 2, status: 'burning'}

      const hit = step(step(step(duel, castAtFlank)))

      expect(hit.summons.find(({id}) => id === target.id)?.hp).toBe(target.hp - 2)
    },
  )

  it('should put water on every adjacent tile and use the front summon for a chain', () => {
    const initial = createDuel()
    const main = step(initial, cast('water-ball', 'enemy'), cast('summon-boulder', 'self', 'front'))
    const after = step(main)
    expect(after.terrain.opponent.center).toBeUndefined()
    expect(Object.keys(after.terrain.opponent)).toHaveLength(4)
    const next = step(after)
    const chain = step(step(next, cast('chain-lightning', 'enemy')))
    expect(next.summons[0]?.hp).toBe(1)
    expect(chain.summons).toHaveLength(0)
  })

  it('should leave the Water Ball impact tile dry for a later terrain spell', () => {
    const waterBall = cast('water-ball', 'enemy')
    const nextTurn = step(step(step(createDuel(), waterBall)))
    const veil = step(nextTurn, cast('dark-veil', 'enemy', 'center'))

    expect(veil.terrain.opponent.center).toEqual({duration: 1, status: 'dark-smoke'})
    expect(step(veil).fighters.opponent.hp).toBe(nextTurn.fighters.opponent.hp)
  })

  it('should pay for consume from current summon health and reward elemental mana to the zone', () => {
    const main = step(createDuel(), cast('fire-mana-spirit', 'self', 'left', 'medium'))
    expect(main.summons[0]?.hp).toBe(1)
    const next = step(main, cast('consume', main.summons[0]?.id))
    expect(next.fighters.wizard.mana.fire).toBe(4)
    expect(next.summons).toHaveLength(0)
    const shot = step(next, cast('fire-bolt', 'enemy'))
    expect(shot.fighters.wizard.mana.fire).toBe(2)
    expect(shot.fighters.wizard.mana.mana).toBe(next.fighters.wizard.mana.mana)
  })

  it.each([
    [1, 10],
    [2, 17],
  ])('should apply all %i active refunds after one casting cancellation', (count, mana) => {
    const traps = Array.from({length: count}, () => cast('arm', 'own-main-canceled'))
    const ready = step(step(createDuel(), traps))
    const main = step(ready, cast('meteor', 'enemy', 'center', 'overhead', 'large'))
    const after = step(main, null, cast('wind-interrupt', 'enemy'))

    expect(after.fighters.wizard.mana.mana).toBe(mana)
    expect(after.fighters.wizard.traps).toEqual([])
    expect(after.phase).toBe('followUp')
    expect(after.fighters.opponent.hp).toBe(18)
    const next = step(after)
    expect(next.fighters.wizard.mana.mana).toBe(mana)
    expect(step(next).fighters.wizard.mana.mana).toBe(MAX_MANA)
  })

  it('should spend all eligible Wind Surf traps on the same wind damage', () => {
    const trap = cast('arm', 'wind-surf')
    const ready = step(step(createDuel(), [trap, trap]))
    const resolved = step(ready, null, cast('wind-cut', 'enemy', 'left'))

    expect(resolved.fighters.wizard.airborne).toBe(3)
    expect(resolved.fighters.wizard.traps).toEqual([])
  })

  it('should spend all eligible overflow traps without duplicating summons in occupied slots', () => {
    const trap = cast('arm', 'overflowing-mana')
    const ready = step(step(createDuel(), [trap, trap]))
    ready.fighters.wizard.mana.mana = 2 * MAX_MANA
    const resolved = step(ready, cast('fire-bolt', 'enemy'))

    expect(resolved.summons).toHaveLength(4)
    expect(resolved.fighters.wizard.traps).toEqual([])
  })

  it('should record which bolt was redirected and its old and new targets', () => {
    const bolt = cast('fire-bolt', 'enemy')
    const main = step(createDuel(), [bolt, bolt])
    const projectile = main.flying[1]?.uid
    const resolved = resolvePhase(main, null, cast('wind-redirect', projectile, 'enemy'))
    if (!resolved.ok) {
      throw new Error(resolved.message)
    }
    expect(resolved.events.map(({text}) => text)).toContain(
      '주황 · 불 볼트 (1-main-wizard-1) 궤도 변경 · 주황 가운데 → 청록 가운데',
    )
    expect(resolved.duel.fighters.wizard.hp).toBe(16)
    expect(resolved.duel.fighters.opponent.hp).toBe(16)
    expect(main.flying[1]?.target.side).toBe('opponent')
  })

  it.each([
    {harmony: true, hp: 18},
    {harmony: false, hp: 14},
  ])('should apply fire immunity to dragon breath with harmony=$harmony', ({harmony, hp}) => {
    const duel = createDuel()
    const {opponent} = duel.fighters
    opponent.mana = {...opponent.mana, earth: 1, fire: 1, water: 1, wind: 1}
    const trap = harmony ? cast('arm', 'elemental-harmony') : null
    const summoned = step(duel, cast('summon-dragon', 'self'), trap)
    const ready = step(summoned)
    expect(ready.fighters.opponent.harmony).toBe(harmony)
    ready.terrain.opponent.center = {duration: 2, status: 'frozen'}

    const followUp = step(ready)
    const result = step(followUp, null, cast('ice-cover'))
    expect(result.fighters.opponent.hp).toBe(hp)
    expect(result.fighters.opponent.cover).toBe(2)
  })

  it('should apply meteor damage to a co-located dragon despite the caster quick guard', () => {
    const summon = step(createDuel(), null, cast('summon-dragon', 'self'))
    const ready = step(summon)
    const meteor = cast('meteor', 'enemy', 'center', 'diagonal', 'small')
    const incoming = step(ready, meteor)

    const hit = step(incoming, null, cast('quick-guard'))
    expect(hit.fighters.opponent.hp).toBe(18)
    expect(hit.summons.find(({spell}) => spell === 'summon-dragon')?.hp).toBe(3)
  })

  it('should intercept a redirected meteor consistently for equivalent ground destinations', () => {
    const boulder = cast('summon-boulder', 'self', 'front')
    const ready = step(step(createDuel(), null, boulder))
    const meteor = cast('meteor', 'enemy', 'left', 'diagonal', 'small')
    const flight = step(ready, meteor)
    const summonId = ready.summons[0].id
    const react = (target: string) =>
      step(flight, null, [
        cast('wind-redirect', flight.flying[0].uid, {position: 'center', target}),
        cast('quick-guard'),
      ])

    const bySide = react('self')
    expect(bySide.fighters.opponent.hp).toBe(ready.fighters.opponent.hp)
    expect(react(summonId)).toEqual(bySide)
  })

  it('should identify the meteor and its original target when redirect orders conflict', () => {
    const main = step(createDuel(), cast('meteor', 'enemy', 'center', 'overhead', 'small'))
    const projectile = main.flying[0]?.uid
    const resolved = resolvePhase(
      main,
      cast('wind-redirect', projectile, {position: 'left', target: 'enemy'}),
      cast('wind-redirect', projectile, {position: 'right', target: 'enemy'}),
    )
    if (!resolved.ok) {
      throw new Error(resolved.message)
    }
    expect(resolved.events.filter(({kind}) => kind === 'counter').map(({text}) => text)).toEqual([
      '청록·주황 · 메테오 (1-main-wizard-0) 궤도 변경 충돌 · 주황 가운데 유지',
    ])
    expect(resolved.duel.fighters.opponent.hp).toBe(17)
  })
})

describe('dragon orders', () => {
  it('should enforce one dragon per caster across a single submission', () => {
    const duel = createDuel()
    duel.fighters.wizard.mana.fire = 4
    const dragon = cast('summon-dragon', 'self')

    expect(resolvePhase(duel, [dragon, dragon], null)).toMatchObject({
      message: expect.stringContaining('한 마리'),
      ok: false,
    })
    expect(step(duel, dragon).summons).toHaveLength(1)
  })

  it.each([null, cast('quick-guard')])(
    'should let a bolt aimed at a center dragon bypass defenses with reaction %j',
    (reaction) => {
      const duel = createDuel()
      duel.fighters.opponent.mana.earth = 4
      const summoned = step(duel, null, [
        cast('summon-boulder', 'self', 'front'),
        cast('summon-dragon', 'self'),
      ])
      const next = step(summoned)
      const dragon = next.summons.find(({spell}) => spell === 'summon-dragon')
      const flight = step(next, cast('ice-bolt', dragon?.id))
      const hit = step(flight, null, reaction)

      expect(hit.summons.find(({id}) => id === dragon?.id)?.hp).toBeLessThan(dragon?.hp ?? 0)
      expect(hit.summons.find(({spell}) => spell === 'summon-boulder')?.hp).toBe(
        flight.summons.find(({spell}) => spell === 'summon-boulder')?.hp,
      )
    },
  )
})

describe('reviewed duel rules', () => {
  it('should apply the highest-priority terrain pair independently of order', () => {
    const frost = cast('frost-field', 'enemy', 'front')
    const lava = cast('volcanic-eruption', 'enemy', 'front')
    const meteor = cast('meteor', 'self', 'front', 'overhead', 'medium')
    const terrain = (orders: Orders) => {
      const duel = createDuel()
      duel.fighters.wizard.mana.water = 8
      duel.fighters.wizard.mana.fire = 8
      return step(step(duel, orders, meteor)).terrain.opponent.front
    }
    expect(terrain([frost, lava])).toEqual({duration: 2, status: 'lava'})
    expect(terrain([lava, frost])).toEqual({duration: 2, status: 'lava'})
  })

  it('should trigger a trap from turn-end damage before refilling mana', () => {
    const main = step(
      createDuel(),
      [cast('hex', 'enemy'), cast('arm', 'exploit-weak')],
      cast('summon-boulder', 'self', 'front'),
    )
    const second = step(main)
    const boulder = second.summons[0]
    const bolts = Array.from({length: 4}, () => cast('fire-bolt', 'enemy'))
    const flight = step(second, null, [cast('consume', boulder.id), ...bolts])
    const followUp = step(flight)

    expect(followUp.fighters.opponent).toMatchObject({hp: 18, mana: {mana: 0}})
    const next = step(followUp)
    expect(next.fighters.opponent).toMatchObject({hp: 15, mana: {mana: MAX_MANA}})
    expect(next.fighters.wizard.hp).toBe(followUp.fighters.wizard.hp + 2)
    expect(next.fighters.wizard.traps).toEqual([])
  })

  it('should reevaluate state traps in installation order', () => {
    const duel = createDuel()
    const installed = [
      {from: 1, id: '666', through: 2},
      {from: 1, id: 'exploit-weak', through: 2},
    ]
    duel.fighters.wizard.traps.push(...installed)
    const opponent = duel.fighters.opponent
    opponent.hp = 7
    Object.assign(opponent.mana, {fire: 6, mana: 2, water: 6})
    const resolved = step(duel, cast('hex', 'enemy'), cast('arm', 'enemy-projectile'))
    expect(resolved.winner).toBe('wizard')
    expect(resolved.fighters.wizard.traps.map(({id}) => id)).not.toContain('666')
  })

  it('should keep a burn already due and refresh the following two turns', () => {
    const hex = cast('hex', 'enemy')
    const secondTurn = step(step(createDuel(), hex))
    const thirdTurn = step(step(secondTurn, hex))
    expect(thirdTurn.fighters.opponent).toMatchObject({burn: 2, hp: 15})
    const fourthTurn = step(step(thirdTurn))
    const fifthTurn = step(step(fourthTurn))
    expect(fifthTurn.fighters.opponent).toMatchObject({burn: 0, hp: 13})
  })

  it('should reject piercing on non-bolts and keep piercing on the water bolt', () => {
    const duel = createDuel()
    const impossible = {...cast('thunderstorm', 'enemy'), pierce: true}
    expect(resolvePhase(duel, impossible, null)).toMatchObject({
      message: expect.stringContaining('관통'),
      ok: false,
    })
    const bolt = {...cast('water-ball', 'enemy'), pierce: true}
    expect(step(duel, bolt).flying[0]?.pierce).toBe(true)
  })
})

describe('projectile reviews', () => {
  it('should use caster altitude from launch even when Wind Surf activates in flight', () => {
    const ready = step(step(createDuel(), cast('arm', 'wind-surf')))
    const fired = resolvePhase(ready, cast('fire-bolt', 'enemy'), cast('wind-cut', 'enemy', 'left'))
    if (!fired.ok) {
      throw new Error(fired.message)
    }
    const moments = fired.events.filter(({kind}) => kind === 'launch' || kind === 'trap')
    expect(moments.map(({kind}) => kind)).toEqual(['launch', 'trap'])
    expect(fired.duel.fighters.wizard.airborne).toBe(3)
    expect(step(fired.duel).fighters.opponent.hp).toBe(16)
  })

  it.each([
    [1, 9, 2],
    [2, 11, 0],
  ])(
    'should launch copies from %i volley traps before a redirect',
    (trapCount, shots, defenderHp) => {
      const traps = Array.from({length: trapCount}, () => cast('arm', 'sevenfold-volley'))
      const setup = step(createDuel(), [
        ...traps,
        cast('fire-mana-spirit', 'self', 'left', 'large'),
        cast('fire-mana-spirit', 'self', 'right', 'small'),
      ])
      const ready = step(
        setup,
        setup.summons.map(({id}) => cast('consume', id)),
      )
      const bolts = Array.from({length: 7}, () => cast('fire-bolt', 'enemy'))
      const fired = resolvePhase(ready, bolts, null)
      if (!fired.ok) {
        throw new Error(fired.message)
      }

      expect(fired.duel.flying).toHaveLength(shots)
      expect(new Set(fired.duel.flying.map(({uid}) => uid)).size).toBe(shots)
      expect(fired.duel.fighters.wizard.traps).toEqual([])
      expect(fired.events.filter(({kind}) => kind === 'trap')).toHaveLength(trapCount)
      expect(fired.events.filter(({kind}) => kind === 'launch')).toHaveLength(shots)
      const original = fired.duel.flying.filter(({trapCopy}) => !trapCopy).at(-1)
      const resolved = step(fired.duel, null, cast('wind-redirect', original?.uid, 'enemy'))
      expect(resolved.fighters.wizard.hp).toBe(16)
      expect(resolved.fighters.opponent.hp).toBe(defenderHp)
    },
  )

  it('should let volley copies reach the barrier before the main projectiles', () => {
    const setup = step(createDuel(), [
      cast('arm', 'sevenfold-volley'),
      cast('fire-mana-spirit', 'self', 'left', 'large'),
      cast('fire-mana-spirit', 'self', 'right', 'small'),
    ])
    const ready = step(
      setup,
      setup.summons.map(({id}) => cast('consume', id)),
      cast('prepare-barrier'),
    )
    expect(ready.fighters.opponent.barrier).toBe(4)

    const volley = [
      cast('stone-bont', 'enemy'),
      ...Array.from({length: 6}, () => cast('fire-bolt', 'enemy')),
    ]
    const result = resolvePhase(step(ready, volley), null, null)
    if (!result.ok) {
      throw new Error(result.message)
    }
    expect(result.duel.fighters.opponent.hp).toBe(1)
    const arrivals = result.events.filter(
      ({amount, cast, kind}) => kind === 'impact' && cast?.projectile && amount === undefined,
    )
    expect(arrivals.slice(0, 3).map(({cast}) => [cast?.id, Boolean(cast?.trapCopy)])).toEqual([
      ['fire-bolt', true],
      ['fire-bolt', true],
      ['stone-bont', false],
    ])
  })

  it('should preserve a sequence that targets an opponent before an allied summon', () => {
    const meteor = cast('meteor', 'enemy', 'front', 'overhead', 'small')
    const boulder = cast('summon-boulder', 'self', 'front')
    const secondTurn = step(step(step(createDuel(), boulder, meteor)))
    const ally = secondTurn.summons.find(({spell}) => spell === 'summon-boulder')
    const parts = [cast('fire-bolt', 'enemy'), cast('water-ball', ally?.id)]

    expect(secondTurn.terrain.wizard.front?.status).toBe('burning')
    const flight = step(secondTurn, {...cast('sequence'), parts})
    expect(flight.flying.map(({id}) => id)).toEqual(['fire-bolt', 'water-ball'])
    expect(step(flight).fighters.opponent.hp).toBe(15)
  })

  it('should spend both active detection traps on the same incoming projectile', () => {
    const detection = cast('arm', 'enemy-projectile')
    const armed = step(step(createDuel(), null, [detection, detection]))
    const bolt = {...cast('stone-bont', 'enemy'), pierce: true}
    const flight = step(armed, bolt)
    const result = resolvePhase(flight, null, null)
    if (!result.ok) {
      throw new Error(result.message)
    }

    expect(result.duel.fighters.opponent.hp).toBe(armed.fighters.opponent.hp)
    expect(result.duel.fighters.opponent.traps).toEqual([])
    expect(result.events.filter(({kind}) => kind === 'trap')).toHaveLength(2)
  })

  it.each([
    ['sequence', 5],
    ['independent orders', 6],
  ])('should resolve projectile terrain at the correct boundary for %s', (kind, damage) => {
    const meteor = cast('meteor', 'enemy', 'front', 'overhead', 'small')
    const secondTurn = step(step(step(createDuel(), null, meteor)))
    const waterBall = cast('water-ball', 'enemy')
    const fireBolt = cast('fire-bolt', 'enemy')
    const parts = [waterBall, fireBolt]
    const orders = kind === 'sequence' ? {...cast('sequence'), parts} : parts

    expect(secondTurn.terrain.wizard.front?.status).toBe('burning')
    const flight = step(secondTurn, null, orders)
    const result = step(flight)
    expect(result.terrain.wizard.front?.status).toBe('steam')
    expect(result.fighters.wizard.hp).toBe(secondTurn.fighters.wizard.hp - damage)
  })

  it('should spend ice cover on the first eligible projectile', () => {
    const frozen = step(step(createDuel(), cast('frost-field', 'enemy')))
    const ready = step(frozen, null, cast('ice-cover'))
    const meteor = cast('meteor', 'enemy', 'center', 'overhead', 'small')
    const bolt = cast('fire-bolt', 'enemy')
    const resolved = step(step(ready, [meteor, bolt]))

    expect(ready.fighters.opponent.cover).toBe(2)
    expect(resolved.fighters.opponent).toMatchObject({cover: 0, hp: 16})
  })

  it('should spend the prepared barrier on the first eligible hit', () => {
    const ready = step(step(createDuel()), null, cast('prepare-barrier'))
    const bolt = cast('fire-bolt', 'enemy')
    const flight = step(ready, [bolt, bolt])
    const resolved = step(flight)

    expect(ready.fighters.opponent.barrier).toBe(4)
    expect(resolved.fighters.opponent).toMatchObject({barrier: 0, hp: 16})
  })

  it('should renew ward duration without giving back its spent charge this turn', () => {
    const secondTurn = step(step(createDuel(), cast('ward')))
    const main = step(
      secondTurn,
      [cast('wind-cut', 'self', 'left'), cast('ward')],
      cast('fire-bolt', 'enemy'),
    )
    const reaction = step(main)
    expect(reaction.fighters.wizard).toMatchObject({hp: 15, ward: 3, wardUsed: true})
    expect(step(reaction).fighters.wizard).toMatchObject({hp: 15, ward: 2, wardUsed: false})
  })

  it('should activate a prepared barrier after the current turn ends', () => {
    const meteor = cast('meteor', 'enemy', 'center', 'overhead', 'small')
    const followUp = step(step(createDuel(), meteor))
    const secondTurn = step(followUp, null, cast('prepare-barrier'))

    expect(followUp.fighters.opponent.hp).toBe(17)
    expect(secondTurn.fighters.opponent).toMatchObject({barrier: 4, hp: 13})
    const flight = step(secondTurn, cast('fire-bolt', 'enemy'))
    const hit = step(flight)
    expect(hit.fighters.opponent.hp).toBe(secondTurn.fighters.opponent.hp)
    expect(hit.fighters.opponent.barrier).toBeLessThan(4)
    expect(step(hit).fighters.opponent.barrier).toBe(0)
  })

  it('should split the boosted flight damage between both flanks', () => {
    const initial = createDuel()
    const left = cast('summon-boulder', 'self', 'left')
    const right = cast('summon-boulder', 'self', 'right')
    const prepared = step(initial, null, [left, right])
    const duel = step(prepared)
    duel.fighters.wizard.airborne = 1
    duel.fighters.opponent.traps.push({from: duel.turn, id: 'bolt-split', through: duel.turn})
    const flight = step(duel, cast('stone-bont', 'enemy'))
    const result = step(flight)

    expect(result.summons.map(({hp}) => hp)).toEqual(duel.summons.map(({hp}) => hp - 2))
    expect(result.fighters.opponent.hp).toBe(duel.fighters.opponent.hp)
  })

  it.each([
    ['ice-bolt', 'fire-bolt'],
    ['fire-bolt', 'ice-bolt'],
  ])('should reject a mixed-precision sequence %s then %s', (first, second) => {
    const parts = [cast(first, 'enemy'), cast(second, 'enemy')]
    expect(resolvePhase(createDuel(), {...cast('sequence'), parts}, null)).toMatchObject({
      message: expect.stringContaining('시전 방식'),
      ok: false,
    })
  })

  it('should keep the submitted order within a same-precision sequence', () => {
    const parts = [cast('stone-bont', 'enemy'), cast('fire-bolt', 'enemy')]
    const main = step(createDuel(), {...cast('sequence'), parts})
    expect(main.flying.map(({id}) => id)).toEqual(['stone-bont', 'fire-bolt'])
  })
})
