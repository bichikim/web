import {type ServerResponse} from 'node:http'
import {HostResourceBudget} from './host-resource-budget'
import {roomCaller} from './transport'

const MAX_CALLER_STREAMS = 8
const MAX_TOTAL_STREAMS = 64

export class RoomStreamLimits {
  private readonly callers = new Map<string, number>()
  private readonly resources: HostResourceBudget
  private active = 0

  constructor(resources = new HostResourceBudget()) {
    this.resources = resources
  }

  reserve(response: ServerResponse): (() => void) | null {
    const caller = roomCaller(response.req)
    const occupied = this.callers.get(caller) ?? 0
    if (response.destroyed || occupied >= MAX_CALLER_STREAMS || this.active >= MAX_TOTAL_STREAMS) {
      return null
    }
    const releaseResource = this.resources.reserve(caller, 'connection')
    if (releaseResource === null) {
      return null
    }
    this.active += 1
    this.callers.set(caller, occupied + 1)
    let reserved = true

    const release = () => {
      if (!reserved) {
        return
      }
      reserved = false
      response.off('close', release)
      this.active -= 1
      releaseResource()
      const remaining = (this.callers.get(caller) ?? 1) - 1
      if (remaining === 0) {
        this.callers.delete(caller)
      } else {
        this.callers.set(caller, remaining)
      }
    }
    response.once('close', release)
    return release
  }

  open(response: ServerResponse, connect: () => boolean): boolean {
    const release = this.reserve(response)
    if (release === null) {
      return false
    }
    try {
      if (connect()) {
        return true
      }
      release()
      return false
    } catch (error) {
      release()
      throw error
    }
  }
}
