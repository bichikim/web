/** Caps frame production over time and tolerates jitter around display slots. */
export const createFrameCadence = (framesPerSecond: number) => {
  const MILLISECONDS_PER_SECOND = 1000
  const MAX_REFRESH_JITTER_MS = 4
  const SLOT_MARGIN_DIVISOR = 3
  const interval = MILLISECONDS_PER_SECOND / framesPerSecond
  const margin = interval / SLOT_MARGIN_DIVISOR
  const jitter = Math.min(MAX_REFRESH_JITTER_MS, margin)
  const rounding = 1e-6
  // Faster displays already provide multiple opportunities to meet a capped frame slot.
  const followsDisplay = (refreshInterval: number | undefined) =>
    refreshInterval !== undefined && refreshInterval >= interval - margin
  let next: number | undefined
  return {
    due(time: number, refreshInterval?: number) {
      const tolerance = followsDisplay(refreshInterval) ? jitter : rounding
      return next === undefined || time - next >= -tolerance
    },
    record(time: number, refreshInterval?: number) {
      const start = next ?? time
      // A callback just after the following boundary can still serve the earlier slot.
      const tolerance = followsDisplay(refreshInterval) ? -jitter : rounding
      const missed = Math.max(0, Math.floor((time - start + tolerance) / interval))
      next = start + (missed + 1) * interval
    },
    reset() {
      next = undefined
    },
  }
}
