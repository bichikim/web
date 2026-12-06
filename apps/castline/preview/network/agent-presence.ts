import {type Room} from './types'

export const AGENT_IDLE_MS = 90_000

export function hasActiveAgent(room: Room, token: string | undefined, now: number): boolean {
  return (
    token !== undefined &&
    (room.agents.get(token) ?? 0) > now &&
    room.seats.authorize(token) !== null
  )
}
