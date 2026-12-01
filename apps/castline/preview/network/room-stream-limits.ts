import {type ServerResponse} from 'node:http'

const MAX_CALLER_STREAMS = 8
const MAX_TOTAL_STREAMS = 64

export class RoomStreamLimits {
  private readonly callers = new Map<string, number>()
  private active = 0

  open(response: ServerResponse, connect: () => boolean): boolean {
    const caller = response.req.socket.remoteAddress ?? ''
    const occupied = this.callers.get(caller) ?? 0
    if (response.destroyed || occupied >= MAX_CALLER_STREAMS || this.active >= MAX_TOTAL_STREAMS) {
      return false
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
      const remaining = (this.callers.get(caller) ?? 1) - 1
      if (remaining === 0) {
        this.callers.delete(caller)
      } else {
        this.callers.set(caller, remaining)
      }
    }
    response.once('close', release)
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
