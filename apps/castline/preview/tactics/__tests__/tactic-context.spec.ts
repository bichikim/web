import {describe, expect, it} from 'vitest'
import {createDuel, resolvePhase} from '../../duel/resolve-phase'
import {type Duel, type Orders} from '../../duel/types'
import {execute} from '../execute'
import {tacticContext} from '../tactic-context'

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
})
