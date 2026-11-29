import {randomBytes} from 'node:crypto'
import {type Side, SIDES} from '../duel/types'

interface Handoff {
  readonly expires: number
  readonly key: string
}

export type Handoffs = Partial<Record<Side, Handoff>>

const validityMs = 600_000
const tokenBytes = 24

export function issueHandoff(handoffs: Handoffs, side: Side, now: number): string {
  const key = randomBytes(tokenBytes).toString('base64url')
  handoffs[side] = {expires: now + validityMs, key}
  return key
}

export function claimHandoff(handoffs: Handoffs, key: string, now: number): Side | undefined {
  const side = SIDES.find((candidate) => handoffs[candidate]?.key === key)
  if (side === undefined) {
    return undefined
  }
  const handoff = handoffs[side]
  delete handoffs[side]
  return handoff && handoff.expires > now ? side : undefined
}
