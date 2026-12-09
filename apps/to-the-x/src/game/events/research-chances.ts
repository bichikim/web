import {
  MAXIMUM_RESEARCH_LEVEL,
  MINIMUM_RESEARCH_LEVEL,
  RESEARCH_SCALE,
  type ResearchStage,
} from './research-scale'
export interface OutcomeChances {
  readonly success: number
  readonly partial: number
  readonly failure: number
}
export interface ResearchAdjustment {
  readonly minimumLevel: typeof MINIMUM_RESEARCH_LEVEL
  readonly maximumLevel: typeof MAXIMUM_RESEARCH_LEVEL
  readonly scale: readonly ResearchStage[]
  readonly base: OutcomeChances
  readonly effective: OutcomeChances
  readonly level: number
  readonly bonus: number
}
const TOTAL = 100
const MAXIMUM_BONUS = 25
const RESEARCH_CAP = 95
export const researchChances = (base: OutcomeChances, level: number): ResearchAdjustment => {
  const bonus = Math.min(
    Math.round((level / MAXIMUM_RESEARCH_LEVEL) * MAXIMUM_BONUS),
    Math.max(base.success, RESEARCH_CAP) - base.success,
  )
  const success = base.success + bonus
  const remaining = TOTAL - success
  const previous = base.failure + base.partial
  const failure = previous === 0 ? 0 : Math.floor((remaining * base.failure) / previous)
  return {
    base,
    bonus,
    effective: {failure, partial: remaining - failure, success},
    level,
    maximumLevel: MAXIMUM_RESEARCH_LEVEL,
    minimumLevel: MINIMUM_RESEARCH_LEVEL,
    scale: RESEARCH_SCALE,
  }
}
