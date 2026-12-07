import type {EventDraft} from './types'
const DEFAULT_CHANCE = 25
const TOTAL_CHANCE = 100
export const outcomeChances = (draft: Omit<EventDraft, 'preset'>) => {
  const failure = draft.failure ? (draft.failureChance ?? DEFAULT_CHANCE) : 0
  const partial = draft.partial ? (draft.partialChance ?? DEFAULT_CHANCE) : 0
  return {failure, partial, success: TOTAL_CHANCE - failure - partial}
}
