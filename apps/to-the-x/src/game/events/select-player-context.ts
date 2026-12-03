import type {EventTask, PlayerContext} from './player-context'

const RECENT_COUNT = 2
const RELATED_COUNT = 3
export const selectPlayerContext = (
  context: PlayerContext,
  place: string,
  task: EventTask,
): PlayerContext => {
  const recent = context.decisions.slice(-RECENT_COUNT)
  const recentIds = new Set(recent.map((entry) => entry.id))
  const related = context.decisions
    .map((entry, index) => ({
      entry,
      index,
      relevance: (entry.place === place ? 2 : 0) + (entry.task === task ? 1 : 0),
    }))
    .filter(({entry, relevance}) => relevance > 0 && !recentIds.has(entry.id))
    .sort(
      (left, right) =>
        right.relevance - left.relevance ||
        right.entry.importance - left.entry.importance ||
        right.index - left.index,
    )
    .slice(0, RELATED_COUNT)
    .map(({entry}) => entry)
  return {...context, decisions: [...related, ...recent]}
}
