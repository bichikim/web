import settings from '../../docs/magic.json'
import {nearby, sideName} from './board'
import {GROUND_NAMES, POS_NAMES} from './catalog'
import {formula} from './formula'
import {type BattleEvent, type Duel, type Ground, type GroundStatus, type Location} from './types'

export interface GroundChange extends Location, Ground {}

const statusKeys: Record<GroundStatus, string> = {
  burning: 'fire',
  'dark-liquid': 'dark-liquid',
  'dark-smoke': 'dark',
  frozen: 'ice',
  'holy-water': 'holy-water',
  lava: 'lava',
  steam: 'steam',
  water: 'water',
}

interface Reaction {
  readonly inputs: readonly string[]
  readonly priority?: string
  readonly result: {
    readonly action: 'clear' | 'set' | 'keep'
    readonly status?: GroundStatus
    readonly duration?: number | string
  }
  readonly effects?: readonly {
    readonly target: string
    readonly effects: readonly {readonly hp: number}[]
  }[]
}

const priorities = settings.groundReactionPriority
const reactions = (settings.groundReactions as Reaction[]).toSorted((first, second) => {
  const rank = (priority: string | undefined) =>
    priority ? priorities.indexOf(priority) : priorities.length
  return rank(first.priority) - rank(second.priority)
})

function react(
  current: Ground,
  incoming: readonly Ground[],
): {reaction: Reaction; index: number} | null {
  const source = statusKeys[current.status]
  for (const reaction of reactions) {
    const [first, second] = reaction.inputs
    if (first === source || second === source) {
      const match = first === source ? second : first
      const index = incoming.findIndex((ground) => statusKeys[ground.status] === match)
      if (index !== -1) {
        return {index, reaction}
      }
    }
  }
  return null
}

function combine(current: Ground, next: Ground, reaction: Reaction): Ground | null {
  const {result} = reaction
  if (result.action === 'clear') {
    return null
  }
  if (result.action === 'keep' || !result.status || result.duration === undefined) {
    return current
  }
  const duration = formula(result.duration, {
    [`${statusKeys[current.status]}.duration`]: current.duration,
    [`${statusKeys[next.status]}.duration`]: next.duration,
    'current.duration': current.duration,
    'incoming.duration': next.duration,
  })
  return duration > 0 ? {duration, status: result.status} : null
}

function firstPair(changes: readonly Ground[]) {
  for (const reaction of reactions) {
    const [first, second] = reaction.inputs
    const left = changes.findIndex(({status}) => statusKeys[status] === first)
    const right = changes.findIndex(
      ({status}, index) => index !== left && statusKeys[status] === second,
    )
    if (left !== -1 && right !== -1) {
      return {left, reaction, right}
    }
  }
  return null
}

function applyReaction(
  current: Ground,
  next: Ground,
  reaction: Reaction,
  burst: (damage: number) => void,
): Ground | null {
  const damage = Math.abs(reaction.effects?.[0]?.effects[0]?.hp ?? 0)
  if (damage > 0) {
    burst(damage)
  }
  return combine(current, next, reaction)
}

function resolveFields(
  initial: Ground | null,
  changes: Ground[],
  burst: (damage: number) => void,
): Ground | null {
  let current = initial
  while (changes.length > 0) {
    if (current) {
      const match = react(current, changes)
      if (!match) {
        return current
      }
      const [next] = changes.splice(match.index, 1)
      if (next) {
        current = applyReaction(current, next, match.reaction, burst)
      }
    } else {
      const pair = firstPair(changes)
      if (pair) {
        const {left, reaction, right} = pair
        const first = changes[left]
        const second = changes[right]
        changes.splice(Math.max(left, right), 1)
        changes.splice(Math.min(left, right), 1)
        current = applyReaction(first, second, reaction, burst)
      } else {
        const next = changes.shift()
        current = next ? {duration: next.duration, status: next.status} : null
      }
    }
  }
  return current
}

export function applyGround(
  duel: Duel,
  pending: GroundChange[],
  events: BattleEvent[],
  burst: (location: Location, amount: number) => void,
): void {
  const groups = Map.groupBy(pending.splice(0), ({side, position}) => `${side}:${position}`)
  for (const group of groups.values()) {
    const [first] = group
    const {side, position} = first
    const current = resolveFields(duel.terrain[side][position] ?? null, group, (damage) => {
      for (const slot of [position, ...nearby(position)]) {
        burst({position: slot, side}, damage)
      }
    })
    if (current) {
      duel.terrain[side][position] = current
    } else {
      delete duel.terrain[side][position]
    }
    const detail = current
      ? `${GROUND_NAMES[current.status]} ${current.duration}턴`
      : '지형 효과 제거'
    events.push({
      kind: 'terrain',
      side,
      target: {position, side},
      text: `${sideName(side)} ${POS_NAMES[position]} 칸 · ${detail}`,
    })
  }
}
