import {describe, expect, it} from 'vitest'
import {applyOutcomeEffects} from '../apply-outcome-effects'
import {createEffectContext} from '../../../experiments/event-composition/create-effect-context'
import {composeEvent} from '../../../experiments/event-composition/compose'
import {randomDraft} from '../../../experiments/event-composition/random-draft'
import type {EffectContext, EventEffect} from '../effect-contract'

const composition = composeEvent({
  ...randomDraft(731),
  place: 'rocky',
  preset: 'automation',
  task: 'repair',
  trigger: 'operation',
})
if (!composition.ok) {
  throw new Error('Invalid fixture')
}
const context = createEffectContext(composition.event)
const apply = (
  effects: readonly EventEffect[],
  kind: 'success' | 'partial' | 'failure' = 'success',
  input: EffectContext = context,
) => applyOutcomeEffects({context: input, effects, kind, resolution: 'event:1'})

describe('applyOutcomeEffects', () => {
  it('should persist task resolution once without implying population gain', () => {
    const effects = [{delta: 1, kind: 'quantity' as const, target: 'resolution:repair'}]
    const result = apply(effects)
    expect(result.ok).toBe(true)
    if (!result.ok) {
      throw new Error('Expected resolution')
    }
    expect(
      result.context.world.quantities.find((target) => target.id === 'resolution:repair')?.value,
    ).toBe(1)
    expect(
      result.context.world.quantities.filter((target) => target.kind === 'population'),
    ).toEqual(context.world.quantities.filter((target) => target.kind === 'population'))
    expect(apply(effects, 'success', result.context)).toEqual({
      changes: [],
      context: result.context,
      ok: true,
    })
    expect(
      context.world.quantities.find((target) => target.id === 'resolution:repair')?.value,
    ).toBe(0)
  })
  it('should reject task resolution on failure and reject reverting a completed task', () => {
    expect(apply([{delta: 1, kind: 'quantity', target: 'resolution:repair'}], 'failure').ok).toBe(
      false,
    )
    const completed = {
      ...context,
      world: {
        ...context.world,
        quantities: context.world.quantities.map((target) =>
          target.kind === 'resolution' ? {...target, value: 1} : target,
        ),
      },
    }
    expect(
      apply([{delta: -1, kind: 'quantity', target: 'resolution:repair'}], 'failure', completed),
    ).toEqual({code: 'range', ok: false})
  })
  it('should apply real resource, population, research and building losses atomically', () => {
    const effects: EventEffect[] = [
      {delta: -1, kind: 'quantity', target: 'stock:metal'},
      {delta: -1, kind: 'quantity', target: 'population:population'},
      {delta: -1, kind: 'quantity', target: 'research'},
      {delta: -1, kind: 'quantity', target: 'building'},
    ]
    const result = apply(effects, 'failure')
    expect(result.ok).toBe(true)
    if (result.ok) {
      for (const effect of effects) {
        const before = context.world.quantities.find((target) => target.id === effect.target)
        expect(
          result.context.world.quantities.find((target) => target.id === effect.target)?.value,
        ).toBe(before!.value - 1)
      }
      expect(
        result.context.world.quantities.find((target) => target.id === 'building')?.value,
      ).toBe(0)
      expect(result.changes).toHaveLength(4)
      expect(context.world.quantities.find((target) => target.id === 'building')?.value).toBe(1)
    }
  })
  it('should distinguish source reserves from stored resources and allow source loss', () => {
    const result = apply([{delta: -2, kind: 'quantity', target: 'source:metal-ore'}], 'failure')
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.context.world.quantities.find((target) => target.id === 'stock:metal')).toEqual(
        context.world.quantities.find((target) => target.id === 'stock:metal'),
      )
    }
  })
  it('should update and lose information without changing actual reserves', () => {
    const revised = apply([
      {kind: 'information', target: 'information:known', value: '새 관측으로 기록을 수정했다.'},
    ])
    expect(revised.ok).toBe(true)
    if (revised.ok) {
      expect(
        revised.context.world.information.find((target) => target.id === 'information:known')
          ?.value,
      ).toBe('새 관측으로 기록을 수정했다.')
      expect(revised.context.world.quantities).toEqual(context.world.quantities)
    }
    const lost = apply([{kind: 'information', target: 'information:known', value: null}], 'failure')
    expect(
      lost.ok &&
        lost.context.world.information.find((target) => target.id === 'information:known')?.value,
    ).toBeNull()
  })
  it('should prevent repeated application using the resolution record', () => {
    const effects: EventEffect[] = [{delta: 1, kind: 'quantity', target: 'stock:metal'}]
    const first = apply(effects)
    expect(first.ok).toBe(true)
    if (first.ok) {
      const repeated = apply(effects, 'success', first.context)
      expect(repeated).toEqual({changes: [], context: first.context, ok: true})
    }
  })
  it.each(
    (
      [
        [{delta: 1, kind: 'quantity', target: 'relationship'}],
        [{delta: 1, kind: 'quantity', target: 'stock:rare'}],
        [{delta: -1000, kind: 'quantity', target: 'stock:metal'}],
        [{delta: 10000, kind: 'quantity', target: 'stock:metal'}],
        [
          {delta: 1, kind: 'quantity', target: 'stock:metal'},
          {delta: 1, kind: 'quantity', target: 'stock:metal'},
        ],
      ] satisfies EventEffect[][]
    ).map((effects) => ({effects})),
  )(
    'should reject unavailable, oversized or duplicate effects without mutating state: %j',
    ({effects}) => {
      const snapshot = structuredClone(context)
      expect(apply(effects, 'partial').ok).toBe(false)
      expect(context).toEqual(snapshot)
    },
  )
  it('should require both gains and losses for a mixed outcome and prevent budget offsets', () => {
    expect(apply([{delta: 1, kind: 'quantity', target: 'stock:metal'}], 'partial').ok).toBe(false)
    const small = {...context, limits: {...context.limits, partial: {gain: 1, loss: 1}}}
    expect(
      apply(
        [
          {delta: 2, kind: 'quantity', target: 'stock:metal'},
          {delta: -2, kind: 'quantity', target: 'stock:food'},
        ],
        'partial',
        small,
      ).ok,
    ).toBe(false)
  })
  it('should reject source changes on motherships even if a malformed context exposes them', () => {
    const malformed = {
      ...context,
      world: {
        ...context.world,
        quantities: context.world.quantities.map((target) =>
          target.id === 'source:metal-ore' ? {...target, location: 'mothership'} : target,
        ),
      },
    }
    expect(
      apply([{delta: 1, kind: 'quantity', target: 'source:metal-ore'}], 'success', malformed).ok,
    ).toBe(false)
  })
})
