import {type Side} from '../duel/types'
import {type RoomTicket} from './protocol'
import {type Room} from './types'

export type RoomLookup = {code: string} | {watchKey: string}
export type CreateRoomResult = RoomTicket | 'caller-limit' | 'capacity'

export interface WaitLeaseRequest {
  readonly caller: string
  readonly code: string
  readonly side: Side
}

export interface RoomStore {
  create(caller: string): Promise<CreateRoomResult>
  reserveWait(request: WaitLeaseRequest): Promise<(() => Promise<void>) | null>
  access<Result>(
    lookup: RoomLookup,
    mode: 'read' | 'write',
    operation: (room: Room | undefined) => Result | Promise<Result>,
  ): Promise<Result>
  observe(
    code: string,
    signal: AbortSignal,
    receive: (room: Room | undefined) => boolean | Promise<boolean>,
  ): Promise<void>
}
