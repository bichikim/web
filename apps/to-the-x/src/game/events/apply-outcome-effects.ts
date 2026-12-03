import {
  type EffectChange,
  type EffectContext,
  type EffectsResult,
  type EventEffect,
  MAXIMUM_EFFECTS,
  type OutcomeEffects,
} from './effect-contract'
import {resolveEffect} from './resolve-effect'

const validPolarity = (kind: OutcomeEffects['kind'], gain: number, loss: number): boolean => {
  switch (kind) {
    case 'success':
      return gain > 0 && loss === 0
    case 'partial':
      return gain > 0 && loss > 0
    case 'failure':
      return gain === 0
    default: {
      const exhaustive: never = kind
      return exhaustive
    }
  }
}

export interface ApplyOutcomeEffectsOptions {
  readonly context: EffectContext
  readonly effects: readonly EventEffect[]
  readonly kind: OutcomeEffects['kind']
  readonly resolution: string
}
export const applyOutcomeEffects = (options: ApplyOutcomeEffectsOptions): EffectsResult => {
  const {context, effects, kind, resolution} = options
  if (context.world.applied.includes(resolution)) {
    return {changes: [], context, ok: true}
  }
  if (new Set(effects.map((effect) => effect.target)).size !== effects.length) {
    return {code: 'duplicate', ok: false}
  }
  if (effects.length > MAXIMUM_EFFECTS) {
    return {code: 'range', ok: false}
  }
  const changes: EffectChange[] = []
  let gain = 0
  let loss = 0
  for (const effect of effects) {
    const resolved = resolveEffect(context.world, effect)
    if (!resolved.ok) {
      return resolved
    }
    changes.push(resolved.change)
    gain += resolved.gain
    loss += resolved.loss
  }
  const budget = context.limits[kind]
  if (gain > budget.gain || loss > budget.loss) {
    return {code: 'budget', ok: false}
  }
  if (!validPolarity(kind, gain, loss)) {
    return {code: 'polarity', ok: false}
  }
  const changed = new Map(changes.map((change) => [change.target, change]))
  return {
    changes,
    context: {
      ...context,
      world: {
        ...context.world,
        applied: [...context.world.applied, resolution],
        information: context.world.information.map((target) => {
          const change = changed.get(target.id)
          return change !== undefined && typeof change.after !== 'number'
            ? {...target, value: change.after}
            : target
        }),
        quantities: context.world.quantities.map((target) => {
          const change = changed.get(target.id)
          return change !== undefined && typeof change.after === 'number'
            ? {...target, value: change.after}
            : target
        }),
      },
    },
    ok: true,
  }
}
