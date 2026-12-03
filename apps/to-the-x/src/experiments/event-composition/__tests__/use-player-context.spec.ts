/** @vitest-environment jsdom */
import {createRoot, flush} from 'solid-js'
import {beforeEach, describe, expect, it, vi} from 'vitest'
import {usePlayerContext} from '../use-player-context'
import {DEFAULT_PLAYER} from '../../../game/events/player-context'

const KEY = 'to-the-x.experiments.event-composition.context'
beforeEach(() => localStorage.removeItem(KEY))
describe('usePlayerContext', () => {
  it('should preserve active work for research-only edits and invalidate changed story facts', () => {
    const onInvalidate = vi.fn()
    const context = createRoot(() => usePlayerContext({onInvalidate}))
    context.edit({
      ...DEFAULT_PLAYER,
      current: {...DEFAULT_PLAYER.current, research: {analysis: 3}},
    })
    flush()
    expect(onInvalidate).not.toHaveBeenCalled()
    context.edit({...context.value(), current: {...context.value().current, food: 1}})
    flush()
    expect(onInvalidate).toHaveBeenCalledOnce()
    context.edit({...context.value(), current: {...context.value().current, food: Number.NaN}})
    flush()
    expect(context.failed()).toBe(true)
    expect(context.form().current.food).toBeNaN()
    expect(context.value().current.food).toBe(1)
    context.edit({...DEFAULT_PLAYER, current: {...DEFAULT_PLAYER.current, food: -1}})
    flush()
    expect(context.failed()).toBe(true)
    expect(context.value().current.food).toBe(1)
    expect(JSON.parse(localStorage.getItem(KEY)!).player.current.food).toBe(1)
    context.edit({...context.form(), current: {...context.form().current, food: 2}})
    flush()
    expect(context.failed()).toBe(false)
    expect(context.value().current.food).toBe(2)
  })
  it('should persist a decision and tendencies without overwriting current research on repeated snapshots', () => {
    const context = createRoot(() => usePlayerContext())
    const decision = {
      choice: 'resolve',
      choiceId: 'resolve-1',
      id: 'first',
      place: '파코토',
      risk: 3,
      summary: '생존자를 구조한다.',
      task: 'rescue',
      traits: [{delta: 0.5, reason: '구조를 우선한다.', trait: 'care'}],
    } as const
    context.record(decision)
    flush()
    context.edit({
      ...context.value(),
      current: {...context.value().current, research: {rescue: 4}},
    })
    flush()
    context.record(decision)
    flush()
    const restored = createRoot(() => usePlayerContext())
    expect(restored.value().decisions).toHaveLength(1)
    expect(restored.value().traits.care).toBe(5)
    expect(restored.value().current.research.rescue).toBe(4)
    expect(context.form()).toEqual(context.value())
  })
})
