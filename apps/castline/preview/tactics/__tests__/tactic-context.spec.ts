import {describe, expect, it} from 'vitest'
import {createDuel, resolvePhase} from '../../duel/resolve-phase'
import {type Duel, type Order, type Orders} from '../../duel/types'
import {execute} from '../execute'
import {tacticContext} from '../tactic-context'

const cast = (id: string, ...args: unknown[]): Order => ({args, id})

function advance(duel: Duel, orders: Orders = null, opponent: Orders = null): Duel {
  const result = resolvePhase(duel, orders, opponent)
  if (!result.ok) {
    throw new Error(result.message)
  }
  return result.duel
}

describe('tacticContext', () => {
  it.each([
    ['dragon', false],
    ['caster', true],
  ])(
    'should report interception eligibility for an incoming bolt aimed at the %s',
    (target, blockable) => {
      const summon = {args: ['self'], id: 'summon-dragon'}
      const duel = advance(advance(createDuel(), null, summon))
      const unit = target === 'dragon' ? duel.summons[0].id : 'enemy'
      const flight = advance(duel, {args: [unit], id: 'fire-bolt'})
      const context = tacticContext(flight, 'opponent')
      expect(context.incoming).toMatchObject([{blockable, position: 'center'}])

      const script =
        'const shot = battle.incomingProjectiles()[0]; if (shot.blockable) magic.quickGuard()'
      expect(execute(script, context, 'react')).toMatchObject({
        ok: true,
        orders: blockable ? [{id: 'quick-guard'}] : [],
      })
    },
  )

  it('should include airborne bolt bonus in incoming projectile damage for react tactics', () => {
    const duel = createDuel()
    duel.fighters.wizard.airborne = 3
    const reactPhase = advance(duel, cast('fire-bolt', 'enemy'))
    const flight = reactPhase.flying[0]
    expect(flight?.damage).toBe(2)
    expect(flight?.airborneBonus).toBe(1)

    expect(tacticContext(reactPhase, 'opponent').incoming[0]?.damage).toBe(3)
  })

  it('should not mislead react tactics that gate quick guard on reported projectile damage', () => {
    const duel = createDuel()
    duel.fighters.wizard.airborne = 3
    const reactPhase = advance(duel, cast('fire-bolt', 'enemy'))
    const context = tacticContext(reactPhase, 'opponent')
    const script = `const shot = battle.incomingProjectiles()[0]
if (shot && shot.damage <= 2) {
  return
}
magic.quickGuard()`
    const prepared = execute(script, context, 'react')
    expect(prepared.ok).toBe(true)
    expect(prepared.orders).toEqual([{args: [], id: 'quick-guard'}])

    const resolved = resolvePhase(reactPhase, null, prepared.orders)
    if (!resolved.ok) {
      throw new Error(resolved.message)
    }
    expect(resolved.duel.fighters.opponent.hp).toBe(17)
  })
})
