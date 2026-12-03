import {mothershipId} from './mothership-fleet'
import {applyExplorationEffects} from './apply-exploration-effects'
import {researchChances} from './events/research-chances'
import {type Failure, type GameDraft} from './types'
import type {ExecutionMode} from './discovery'
const PERCENT = 100
export const respondExploration = (
  state: GameDraft,
  id: string,
  choiceId: string,
  mode: ExecutionMode,
): Failure | null => {
  const event = state.explorations?.find((entry) => entry.id === id)
  if (
    event?.state.kind !== 'ready' ||
    (event.ship !== undefined && event.ship !== mothershipId(state))
  ) {
    return 'unavailable'
  }
  const {story} = event.state
  if (!story.choices.some((choice) => choice.id === choiceId)) {
    return 'unavailable'
  }
  if (choiceId !== 'ignore' && (state.mothership.kind !== 'ready' || state.hull <= 0)) {
    return 'no-mothership'
  }
  if (mode === 'preview') {
    return null
  }
  if (choiceId === 'ignore') {
    event.state = {acknowledged: false, choiceId, kind: 'finished', outcome: 'ignore', story}
    return null
  }

  const chances = researchChances(
    {failure: 50, partial: 0, success: 50},
    event.player.current.research[event.method] ?? 0,
  )
  const kind = event.draw * PERCENT < chances.effective.success ? 'success' : 'failure'
  const plan = event.plans.find((entry) => entry.choiceId === choiceId && entry.kind === kind)
  if (plan === undefined) {
    return 'unavailable'
  }
  const failure = applyExplorationEffects(state, plan.effects)
  if (failure !== null) {
    return failure
  }
  event.state = {acknowledged: false, choiceId, kind: 'finished', outcome: kind, story}
  return null
}
