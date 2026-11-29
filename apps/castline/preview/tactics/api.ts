import {MAX_SEQUENCE} from '../duel/catalog.ts'
import type {Order} from '../duel/types'
import type {TacticContext} from './tactic-context'

function isAtom(value: unknown): value is Order {
  return (
    typeof value === 'object' &&
    value !== null &&
    'id' in value &&
    typeof value.id === 'string' &&
    'args' in value &&
    Array.isArray(value.args)
  )
}

export function isOrder(value: unknown): value is Order {
  if (!isAtom(value)) {
    return false
  }
  const {parts} = value
  return parts === undefined || (Array.isArray(parts) && parts.every(isAtom))
}

function order(id: unknown, ...args: unknown[]): Order {
  if (typeof id !== 'string') {
    throw new Error('cast의 첫 인수는 주문 ID 또는 조합이어야 합니다.')
  }
  return {args, id}
}

const bolts: Readonly<Record<string, string>> = {
  earth: 'stone-bont',
  fire: 'fire-bolt',
  ice: 'ice-bolt',
  water: 'water-ball',
}

function recipe(element: unknown): Order {
  if (typeof element !== 'string' || !Object.hasOwn(bolts, element)) {
    throw new Error('볼트 속성은 fire, water, ice, earth 중에서 고르세요.')
  }
  return order(bolts[element])
}

export function tacticApi(
  context: TacticContext,
  emit: (action: Order) => Order,
): Readonly<Record<string, unknown>> {
  function cast(action: unknown, ...args: unknown[]): Order {
    if (!isOrder(action)) {
      return emit(order(action, ...args))
    }
    if (action.parts) {
      return emit({
        ...action,
        parts: action.parts.map((part) => ({...part, args: args.length ? args : part.args})),
      })
    }
    return emit({...action, args: args.length ? args : action.args})
  }

  return {
    battle: {
      enemy: () => context.enemy,
      ground: () => context.ground,
      incomingProjectiles: () => context.incoming,
      self: () => context.self,
      summons: (side: unknown = 'enemy') =>
        context.summons.filter(
          ({side: zone}) => zone === (side === 'self' ? context.self.id : context.enemy.id),
        ),
      turn: () => context.turn,
    },
    cast,
    magic: {
      arm: (id: unknown, effect?: unknown) => {
        const allowed =
          id === 'enemy-projectile' ? 'guard' : id === 'own-main-canceled' ? 'refund' : null
        if (effect !== undefined && (!isOrder(effect) || effect.id !== allowed)) {
          throw new Error('이 함정의 조건과 조합할 수 없는 효과입니다.')
        }
        return cast('arm', id)
      },
      barrier: (element: unknown = 'earth') => {
        if (element !== 'earth') {
          throw new Error('현재 보호막 조합은 earth를 사용합니다.')
        }
        return order('guard')
      },
      bolt: (element: unknown, target?: unknown) => cast(recipe(element), target ?? 'enemy'),
      cancelCast: () => cast('wind-interrupt', 'enemy'),
      frostBolt: (target: unknown = 'enemy') => cast('ice-bolt', target),
      frostField: () => order('frost-field'),
      guard: () => cast('guard'),
      hex: (target: unknown = 'enemy') => cast('hex', target),
      iceCover: () => cast('ice-cover'),
      manaRefund: () => order('refund'),
      modify: (part: unknown, modifier: unknown) => {
        if (!isOrder(part) || !Object.values(bolts).includes(part.id) || modifier !== 'pierce') {
          throw new Error('관통은 투사체에 magic.modify(주문, "pierce")로 적용합니다.')
        }
        return {...part, pierce: true}
      },
      prepareBarrier: () => cast('prepare-barrier'),
      projectile: recipe,
      quickGuard: () => cast('quick-guard'),
      sequence: (...parts: unknown[]) => {
        if (parts.length < 2 || parts.length > MAX_SEQUENCE || !parts.every(isOrder)) {
          throw new Error('연속 주문에는 조합 가능한 투사체를 2~7개 넣으세요.')
        }
        return {...order('sequence'), parts}
      },
      summon: (name: unknown) => {
        if (name !== 'dragon') {
          throw new Error('이 조합에서 소환 가능한 대상은 dragon입니다.')
        }
        return order('summon-dragon', 'self')
      },
      ward: () => cast('ward'),
    },
  }
}
