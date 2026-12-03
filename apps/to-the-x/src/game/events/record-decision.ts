import {type DecisionInput, MAXIMUM_DECISIONS, type PlayerContext} from './player-context'

const RECENT_COUNT = 4
const SIGNALS = {
  important: 4,
  maximum: 10,
  ordinary: 1,
}
export const recordDecision = (context: PlayerContext, decision: DecisionInput): PlayerContext => {
  if (decision.choice === 'ignore' || context.decisions.some((entry) => entry.id === decision.id)) {
    return context
  }
  const importance = Math.min(
    SIGNALS.maximum,
    decision.risk + (decision.task === 'rescue' ? SIGNALS.important : SIGNALS.ordinary),
  )
  const entry = {
    choice: decision.choice,
    ...(decision.choiceId === undefined ? {} : {choiceId: decision.choiceId}),
    conditions: {
      energy: context.current.energy,
      food: context.current.food,
      researchLevel: context.current.research[decision.task] ?? 0,
      risk: decision.risk,
    },
    id: decision.id,
    importance,
    place: decision.place,
    summary: decision.summary,
    task: decision.task,
  }
  const decisions = [...context.decisions, entry]
  const recent = decisions.slice(-RECENT_COUNT)
  const recentIds = new Set(recent.map((value) => value.id))
  const retained = decisions
    .filter((value) => !recentIds.has(value.id))
    .map((value, index) => ({index, value}))
    .sort(
      (left, right) => right.value.importance - left.value.importance || right.index - left.index,
    )
    .slice(0, MAXIMUM_DECISIONS - recent.length)
    .sort((left, right) => left.index - right.index)
    .map(({value}) => value)
  return {
    ...context,
    decisions: [...retained, ...recent],
  }
}
