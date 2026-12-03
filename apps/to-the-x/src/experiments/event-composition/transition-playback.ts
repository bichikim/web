import type {
  PlaybackAction,
  PlaybackEvent,
  PlaybackFinished,
  PlaybackState,
  PlaybackWork,
} from './playback-types'

const TOTAL_CHANCE = 100
const advanceWork = (state: PlaybackWork, event: PlaybackEvent): PlaybackWork => {
  const turns = state.turns + 1
  const amount = Math.min(event.work.amount, state.amount + event.work.perTurn)
  if (amount >= event.work.amount && turns >= event.work.minimumTurns) {
    return {amount, kind: 'ready', turns}
  }
  const expired = event.work.deadline !== null && turns >= event.work.deadline
  return {amount, kind: expired ? 'expired' : 'working', turns}
}

const drawOutcome = (
  state: PlaybackWork,
  event: PlaybackEvent,
  value: number,
): PlaybackFinished => {
  if (!Number.isFinite(value) || value < 0 || value >= 1) {
    throw new Error('Outcome draw must be in [0, 1)')
  }
  let cumulative = 0
  for (const outcome of event.outcomes) {
    if (outcome.kind !== 'closed' && outcome.chance !== null) {
      cumulative += outcome.chance
      if (value * TOTAL_CHANCE < cumulative) {
        return {amount: state.amount, kind: 'finished', outcome: outcome.kind, turns: state.turns}
      }
    }
  }
  throw new Error('Completion outcomes must cover the full probability range')
}

export const transitionPlayback = (
  state: PlaybackState,
  event: PlaybackEvent,
  action: PlaybackAction,
): PlaybackState => {
  switch (action.kind) {
    case 'resolve':
      return state.kind === 'choice' ? {amount: 0, kind: 'working', turns: 0} : state
    case 'ignore':
      return state.kind === 'choice' ? {kind: 'ignored'} : state
    case 'turn':
      return state.kind === 'working' ? advanceWork(state, event) : state
    case 'draw':
      return state.kind === 'ready' ? drawOutcome(state, event, action.value) : state
    default: {
      const exhaustive: never = action
      return exhaustive
    }
  }
}
