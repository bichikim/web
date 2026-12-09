const FAILURE_LIMIT = 6
const WINDOW_MS = 10_000
const MAX_TRACKED_CALLERS = 1_024

interface FailureWindow {
  readonly expires: number
  count: number
}

export class CallerFailures {
  private readonly callers = new Map<string, FailureWindow>()

  blocked(caller: string, now: number): boolean {
    const window = this.callers.get(caller)
    return window !== undefined && window.expires > now && window.count >= FAILURE_LIMIT
  }

  record(caller: string, now: number): void {
    const window = this.callers.get(caller)
    if (window !== undefined && window.expires > now) {
      window.count += 1
      return
    }
    this.callers.delete(caller)
    if (this.callers.size >= MAX_TRACKED_CALLERS) {
      const oldest = this.callers.keys().next().value
      if (oldest !== undefined) {
        this.callers.delete(oldest)
      }
    }
    this.callers.set(caller, {count: 1, expires: now + WINDOW_MS})
  }
}
