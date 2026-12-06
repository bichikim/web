import {describe, expect, it} from 'vitest'
import {createDuel, resolvePhase} from '../preview/duel/resolve-phase'
import {type Duel, type Order} from '../preview/duel/types'
import {execute} from '../preview/tactics/execute'
import {tacticContext} from '../preview/tactics/tactic-context'

const cast = (id: string, ...args: unknown[]): Order => ({args, id})

function afterMain(duel: Duel, order: Order): Duel {
  const result = resolvePhase(duel, order, null)
  if (!result.ok) {
    throw new Error(result.message)
  }
  return result.duel
}

describe('incoming projectile damage reporting', () => {
  it('should include airborne bolt bonus in incomingProjectiles damage for react tactics', () => {
    const duel = createDuel()
    duel.fighters.wizard.airborne = 3
    const reactPhase = afterMain(duel, cast('fire-bolt', 'enemy'))
    const flight = reactPhase.flying[0]
    expect(flight?.damage).toBe(2)
    expect(flight?.airborneBonus).toBe(1)

    expect(tacticContext(reactPhase, 'opponent').incoming[0]?.damage).toBe(3)
  })

  it('should mislead react tactics into skipping quick guard when bonus damage exceeds the cap', () => {
    const duel = createDuel()
    duel.fighters.wizard.airborne = 3
    const reactPhase = afterMain(duel, cast('fire-bolt', 'enemy'))
    const context = tacticContext(reactPhase, 'opponent')
    const script = `const shot = battle.incomingProjectiles()[0]
if (shot && shot.damage <= 2) {
  return
}
magic.quickGuard()`
    const prepared = execute(script, context, 'react')
    expect(prepared.ok).toBe(true)
    expect(prepared.orders).toEqual([])

    const resolved = resolvePhase(reactPhase, null, prepared.orders)
    if (!resolved.ok) {
      throw new Error(resolved.message)
    }
    expect(resolved.duel.fighters.opponent.hp).toBe(15)
  })
})