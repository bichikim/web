import {describe, expect, it} from 'vitest'
import {createEffectContext} from '../create-effect-context'
import {composeEvent} from '../compose'
import {randomDraft} from '../random-draft'
import {applyEventChoice} from '../event-choices'
import {DEFAULT_PLAYER} from '../../../game/events/player-context'

describe('createEffectContext', () => {
  it.each([
    {
      preset: 'inheritance',
      risk: '검증에 필요한 조작이 원본 기록을 훼손할 수 있다.',
      task: 'analysis',
    },
    {preset: 'rescue', risk: undefined, task: 'rescue'},
  ] as const)(
    'should provide only the registered information exposure for $preset',
    (selection) => {
      const composition = composeEvent({
        ...randomDraft(731),
        place: 'rocky',
        preset: selection.preset,
        task: selection.task,
        trigger: 'exploration',
      })
      if (!composition.ok) {
        throw new Error('Invalid fixture')
      }
      expect(
        createEffectContext(composition.event).world.information.find(
          (record) => record.id === 'information:known',
        )?.lossRisk,
      ).toBe(selection.risk)
    },
  )

  it.each([
    {place: 'icy', preset: 'rescue', task: 'rescue', trigger: 'exploration'},
    {place: 'orbit', preset: 'automation', task: 'repair', trigger: 'operation'},
    {place: 'icy', preset: 'promise', task: 'transport', trigger: 'exploration'},
    {place: 'icy', preset: 'imbalance', task: 'containment', trigger: 'operation'},
  ] as const)('should provide an unresolved task target for $task', (selection) => {
    const composition = composeEvent({
      deadline: 6,
      failure: true,
      minimumTurns: 2,
      partial: true,
      rate: 10,
      seed: 3966195708,
      workload: 30,
      ...selection,
    })
    if (!composition.ok) {
      throw new Error('Invalid fixture')
    }
    expect(
      createEffectContext(composition.event).world.quantities.find(
        (target) => target.id === `resolution:${selection.task}`,
      ),
    ).toMatchObject({kind: 'resolution', maximum: 1, resource: null, value: 0})
  })
  it('should expand context scores into physical effect quantities without changing resource capacity', () => {
    const draft = applyEventChoice(randomDraft(731), 'task', 'analysis')
    const composition = composeEvent(draft, {
      ...DEFAULT_PLAYER,
      current: {...DEFAULT_PLAYER.current, energy: 6, food: 4, personnel: 3},
    })
    if (!composition.ok) {
      throw new Error('Invalid fixture')
    }
    const context = createEffectContext(composition.event)
    expect(context.world.quantities.find((target) => target.id === 'stock:food')).toMatchObject({
      maximum: 500,
      value: 200,
    })
    expect(context.world.quantities.find((target) => target.id === 'stock:energy')).toMatchObject({
      maximum: 500,
      value: 300,
    })
    expect(
      context.world.quantities.find((target) => target.id === 'population:researcher'),
    ).toMatchObject({maximum: 500, value: 150})
  })
  it('should exclude mothership source reserves, rare resources and relationship effects', () => {
    const composition = composeEvent(applyEventChoice(randomDraft(731), 'place', 'mothership'))
    expect(composition.ok).toBe(true)
    if (composition.ok) {
      const context = createEffectContext(composition.event)
      expect(context.world.quantities.some((target) => target.kind === 'source')).toBe(false)
      expect(context.world.quantities.some((target) => target.resource === 'rare')).toBe(false)
      expect(context.world.quantities.some((target) => target.kind === 'stock')).toBe(true)
      expect(context.world.quantities.some((target) => target.kind === 'building')).toBe(true)
    }
  })
  it('should expose location reserves separately from ship stock and bound gains and losses independently', () => {
    const composition = composeEvent(randomDraft(731))
    if (!composition.ok) {
      throw new Error('Invalid fixture')
    }
    const context = createEffectContext(composition.event)
    expect(
      context.world.quantities.find((target) => target.id === 'source:metal-ore')?.location,
    ).toBe('location')
    expect(context.world.quantities.find((target) => target.id === 'stock:metal')?.location).toBe(
      'mothership',
    )
    expect(context.limits.success.loss).toBe(0)
    expect(context.limits.failure.gain).toBe(0)
    expect(context.limits.partial.gain).toBeGreaterThan(0)
    expect(context.limits.partial.loss).toBeGreaterThan(0)
  })
})
