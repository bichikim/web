import {type Accessor, createMemo, createSignal, untrack} from 'solid-js'
import type {EventChoice, EventStory} from './story-contract'
import type {PlaybackEvent, PlaybackSnapshot} from './playback-types'
import {transitionPlayback} from './transition-playback'
import {applyOutcomeEffects} from '../../game/events/apply-outcome-effects'
import {normalizeContextScore} from '../../game/events/context-score'

const DRAW_RANGE = 0x100000000
export const useEventPlayback = (event: Accessor<PlaybackEvent>, story: Accessor<EventStory>) => {
  const initial = untrack(story)
  const [session, setSession] = createSignal<PlaybackSnapshot>({
    changes: [],
    choiceId: null,
    context: initial.context,
    decision: null,
    research: untrack(event).research,
    state: {kind: 'choice'},
    story: initial,
  })
  const state = () => session().state
  const context = () => session().context
  const changes = () => session().changes
  const decision = () => session().decision ?? null
  const research = () => session().research
  const choiceId = () => session().choiceId ?? null
  const choose = (id: EventChoice['id']) => {
    if (state().kind !== 'choice') {
      return
    }
    const configuration = event()
    const choice = initial.choices.find((entry) => entry.id === id)
    if (choice === undefined) {
      return
    }
    const kind = choice.id === 'ignore' ? 'ignore' : 'resolve'
    const selected =
      kind === 'ignore'
        ? null
        : {
            choice: 'resolve' as const,
            choiceId: choice.id,
            id: initial.id ?? crypto.randomUUID(),
            place: configuration.locationName,
            risk: normalizeContextScore(configuration.research.effective.failure, {
              maximum: 100,
              minimum: 0,
            }),
            summary: choice.text,
            task: configuration.task.id,
          }
    setSession((current) => ({
      ...current,
      choiceId: choice.id,
      decision: selected,
      state: transitionPlayback(current.state, event(), {kind}),
    }))
  }
  const advance = () => {
    const current = session()
    const configuration = event()
    const next = transitionPlayback(current.state, configuration, {kind: 'turn'})
    if (next.kind !== 'ready') {
      if (next !== current.state) {
        setSession({...current, state: next})
      }
      return
    }
    const value = crypto.getRandomValues(new Uint32Array(1))[0] / DRAW_RANGE
    const finished = transitionPlayback(next, configuration, {kind: 'draw', value})
    if (finished.kind !== 'finished') {
      return
    }
    const ending = initial.outcomes.find(
      (entry) => entry.choiceId === current.choiceId && entry.kind === finished.outcome,
    )
    if (ending === undefined) {
      setSession({...current, state: {kind: 'error'}})
      return
    }
    const applied = applyOutcomeEffects({
      context: current.context,
      effects: ending.effects,
      kind: ending.kind,
      resolution: 'event',
    })
    setSession(
      applied.ok
        ? {
            ...current,
            changes: applied.changes,
            context: applied.context,
            research: configuration.research,
            state: finished,
          }
        : {...current, state: {kind: 'error'}},
    )
  }
  const progress = createMemo(() => {
    const current = state()
    return 'amount' in current ? current : null
  })
  const outcome = createMemo(() => {
    const current = state()
    return current.kind === 'finished'
      ? (initial.outcomes.find(
          (ending) => ending.choiceId === choiceId() && ending.kind === current.outcome,
        ) ?? null)
      : null
  })
  return {advance, changes, choiceId, choose, context, decision, outcome, progress, research, state}
}
