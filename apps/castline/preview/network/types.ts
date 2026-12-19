import {type Duel, type Order, type Side} from '../duel/types'
import {type Handoffs} from './handoff'
import {type PrivateLogs, type RecordedPhase, type ReplayArchive} from './replay'
import {type RoomChanges} from './room-changes'
import {type RoomSeats} from './room-seats'

export interface RoomStream {
  send(message: string): void
  close(): void
}

export interface RoomLease {
  readonly renewable?: true
  readonly token: string | null
  readonly expires: number
}

export interface Room {
  readonly leases: Map<string, RoomLease>
  readonly agents: Map<string, number>
  readonly changes: RoomChanges
  readonly code: string
  readonly readTime: () => number
  lastActiveAt: number
  lastProgressAt: number
  readonly creator: string
  readonly seats: RoomSeats
  readonly watchKey: string
  readonly watchers: Set<RoomStream>
  handoffs: Handoffs
  strategies: Partial<Record<Side, string>>
  readonly pending: Set<Side>
  readonly peers: Record<Side, Map<RoomStream, string>>
  orders: Partial<Record<Side, readonly Order[]>>
  scripts: PrivateLogs
  duel: Duel
  history: RecordedPhase[]
  match: number
  readonly replays: ReplayArchive
  revision: number
}
