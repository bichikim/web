interface JourneyWatchers {
  readonly windows: Map<AbortController, number>
  observedAt: number
}

/** A journey accrues time only while at least one foreground watcher is connected. */
export const createJourneyPresence = () => {
  const journeys = new Map<string, JourneyWatchers>()
  return {
    count: (token: string) => journeys.get(token)?.windows.size ?? 0,
    elapsed: (token: string, now: number) => {
      const watchers = journeys.get(token)
      if (watchers === undefined) {
        return 0
      }
      const {observedAt, windows} = watchers
      watchers.observedAt = Math.max(observedAt, now)
      return Math.max(0, Math.min(now, Math.max(...windows.values())) - observedAt)
    },
    join: (token: string, waiter: AbortController, now: number, deadline: number) => {
      const watchers = journeys.get(token) ?? {
        observedAt: now,
        windows: new Map<AbortController, number>(),
      }
      watchers.windows.set(waiter, deadline)
      journeys.set(token, watchers)
    },
    leave: (token: string, waiter: AbortController) => {
      const watchers = journeys.get(token)
      watchers?.windows.delete(waiter)
      if (watchers?.windows.size === 0) {
        journeys.delete(token)
      }
    },
    notify: (token: string) =>
      journeys.get(token)?.windows.forEach((_deadline, waiter) => waiter.abort()),
  }
}
