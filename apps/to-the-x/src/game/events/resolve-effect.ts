import type {
  EffectChange,
  EffectContext,
  EffectQuantity,
  EffectsRejected,
  EventEffect,
} from './effect-contract'
import {validEffectResource} from './valid-effect-resource'

const permitsCompletion = (target: EffectQuantity, delta: number): boolean =>
  target.kind !== 'resolution' || (target.value === 0 && delta === 1)

interface ResolvedEffect {
  readonly ok: true
  readonly change: EffectChange
  readonly gain: number
  readonly loss: number
}
export const resolveEffect = (
  world: EffectContext['world'],
  effect: EventEffect,
): ResolvedEffect | EffectsRejected => {
  const target =
    effect.kind === 'quantity'
      ? world.quantities.find((entry) => entry.id === effect.target)
      : world.information.find((entry) => entry.id === effect.target)
  if (target === undefined) {
    return {code: 'target', ok: false}
  }
  const location = world.locations.find((entry) => entry.id === target.location)
  if (location === undefined) {
    return {code: 'target', ok: false}
  }
  if (effect.kind === 'quantity') {
    const quantity = world.quantities.find((entry) => entry.id === target.id)
    if (quantity === undefined || (quantity.kind === 'source' && location.kind === 'mothership')) {
      return {code: 'target', ok: false}
    }
    if (!validEffectResource(quantity)) {
      return {code: 'target', ok: false}
    }
    const after = quantity.value + effect.delta
    if (
      !Number.isSafeInteger(effect.delta) ||
      effect.delta === 0 ||
      !permitsCompletion(quantity, effect.delta) ||
      after < 0 ||
      after > quantity.maximum
    ) {
      return {code: 'range', ok: false}
    }
    return {
      change: {
        after,
        before: quantity.value,
        location: location.name,
        name: target.name,
        target: target.id,
      },
      gain: Math.max(0, effect.delta) * quantity.unitValue,
      loss: Math.max(0, -effect.delta) * quantity.unitValue,
      ok: true,
    }
  }
  const information = world.information.find((entry) => entry.id === target.id)
  if (
    information === undefined ||
    information.value === effect.value ||
    (effect.value !== null && effect.value.trim().length === 0)
  ) {
    return {code: 'range', ok: false}
  }
  return {
    change: {
      after: effect.value,
      before: information.value,
      location: location.name,
      name: target.name,
      target: target.id,
    },
    gain: effect.value === null ? 0 : information.unitValue,
    loss: effect.value === null ? information.unitValue : 0,
    ok: true,
  }
}
