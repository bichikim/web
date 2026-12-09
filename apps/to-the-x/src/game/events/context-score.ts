export const CONTEXT_SCALE = {maximum: 10, minimum: 0} as const
export const CONTEXT_STEP = 0.01
const PRECISION = 100
export interface ContextRange {
  readonly maximum: number
  readonly minimum: number
}
const rangeSpan = (range: ContextRange) => {
  if (
    !Number.isFinite(range.minimum) ||
    !Number.isFinite(range.maximum) ||
    range.maximum <= range.minimum
  ) {
    throw new Error('Context scores require finite values and an increasing range')
  }
  return range.maximum - range.minimum
}
const fraction = (value: number, range: ContextRange) => {
  if (!Number.isFinite(value)) {
    throw new Error('Context scores require finite values')
  }
  return (
    (Math.min(range.maximum, Math.max(range.minimum, value)) - range.minimum) / rangeSpan(range)
  )
}
export const normalizeContextScore = (value: number, range: ContextRange) =>
  Math.round(fraction(value, range) * CONTEXT_SCALE.maximum * PRECISION) / PRECISION
export const expandContextScore = (score: number, range: ContextRange) => {
  const ratio = fraction(score, CONTEXT_SCALE)
  return range.minimum + ratio * rangeSpan(range)
}
