const MAX_RETAINED_RESOURCES = 128
const MAX_CALLER_RESOURCES = 24
const REPLAY_READ_WINDOW_MS = 1_000
const MAX_REPLAY_READS = 24
const MAX_CALLER_REPLAY_READS = 4

type Resource = 'connection' | 'download'

export class HostResourceBudget {
  private readonly callers = new Map<string, number>()
  private readonly replayCallers = new Map<string, number>()
  private retained = 0
  private replayReads = 0
  private replayWindowEnds = 0

  admitReplayRead(caller: string, now: number): boolean {
    if (now >= this.replayWindowEnds) {
      this.replayWindowEnds = now + REPLAY_READ_WINDOW_MS
      this.replayReads = 0
      this.replayCallers.clear()
    }
    const used = this.replayCallers.get(caller) ?? 0
    if (used >= MAX_CALLER_REPLAY_READS || this.replayReads >= MAX_REPLAY_READS) {
      return false
    }
    this.replayCallers.set(caller, used + 1)
    this.replayReads += 1
    return true
  }

  reserve(caller: string, resource: Resource): (() => void) | null {
    const cost = resource === 'download' ? 2 : 1
    const used = this.callers.get(caller) ?? 0
    if (used + cost > MAX_CALLER_RESOURCES || this.retained + cost > MAX_RETAINED_RESOURCES) {
      return null
    }
    this.retained += cost
    this.callers.set(caller, used + cost)
    let reserved = true

    return () => {
      if (reserved) {
        reserved = false
        this.retained -= cost
        const remaining = (this.callers.get(caller) ?? cost) - cost
        if (remaining === 0) {
          this.callers.delete(caller)
        } else {
          this.callers.set(caller, remaining)
        }
      }
    }
  }
}
