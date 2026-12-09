import {describe, expect, it} from 'vitest'
import {composeEvent} from '../compose'
import {randomDraft} from '../random-draft'
import {transitionPlayback} from '../transition-playback'
import type {PlaybackState} from '../playback-types'

const composed = composeEvent({
  ...randomDraft(731),
  deadline: 3,
  failure: true,
  failureChance: 20,
  minimumTurns: 3,
  partial: true,
  partialChance: 30,
  rate: 4,
  workload: 10,
})
if (!composed.ok) {
  throw new Error('Invalid fixture')
}
const event = composed.event

describe('transitionPlayback', () => {
  it('should require a choice and reach completion on the inclusive deadline', () => {
    const initial: PlaybackState = {kind: 'choice'}
    expect(transitionPlayback(initial, event, {kind: 'turn'})).toBe(initial)
    let state = transitionPlayback(initial, event, {kind: 'resolve'})
    state = transitionPlayback(state, event, {kind: 'turn'})
    expect(state).toEqual({amount: 4, kind: 'working', turns: 1})
    state = transitionPlayback(state, event, {kind: 'turn'})
    expect(state).toEqual({amount: 8, kind: 'working', turns: 2})
    state = transitionPlayback(state, event, {kind: 'turn'})
    expect(state).toEqual({amount: 10, kind: 'ready', turns: 3})
  })
  it('should wait for minimum turns even when the work is already complete', () => {
    const fast = {...event, work: {...event.work, perTurn: 100}}
    const state = transitionPlayback({amount: 0, kind: 'working', turns: 0}, fast, {kind: 'turn'})
    expect(state).toEqual({amount: 10, kind: 'working', turns: 1})
  })
  it.each([
    [0, 'success'],
    [0.49999, 'success'],
    [0.5, 'partial'],
    [0.79999, 'partial'],
    [0.8, 'failure'],
    [0.99999, 'failure'],
  ] as const)('should map draw %s to %s and never reroll a completed event', (value, outcome) => {
    const ready: PlaybackState = {amount: 10, kind: 'ready', turns: 3}
    const finished = transitionPlayback(ready, event, {kind: 'draw', value})
    expect(finished).toEqual({amount: 10, kind: 'finished', outcome, turns: 3})
    expect(transitionPlayback(finished, event, {kind: 'draw', value: 0})).toBe(finished)
    expect(transitionPlayback(finished, event, {kind: 'turn'})).toBe(finished)
    expect(transitionPlayback(finished, event, {kind: 'resolve'})).toBe(finished)
  })
  it('should not accept a draw before completion or restart an ignored event', () => {
    const choice: PlaybackState = {kind: 'choice'}
    expect(transitionPlayback(choice, event, {kind: 'draw', value: 0})).toBe(choice)
    const ignored = transitionPlayback(choice, event, {kind: 'ignore'})
    expect(ignored).toEqual({kind: 'ignored'})
    expect(transitionPlayback(ignored, event, {kind: 'resolve'})).toBe(ignored)
    expect(transitionPlayback(ignored, event, {kind: 'turn'})).toBe(ignored)
  })
  it('should close unfinished work at the deadline without drawing', () => {
    const slow = {...event, work: {...event.work, perTurn: 1}}
    const state = transitionPlayback({amount: 2, kind: 'working', turns: 2}, slow, {kind: 'turn'})
    expect(state).toEqual({amount: 3, kind: 'expired', turns: 3})
    expect(transitionPlayback(state, slow, {kind: 'draw', value: 0})).toBe(state)
  })
  it('should exclude disabled outcomes and support work without a deadline', () => {
    const certain = {
      ...event,
      outcomes: event.outcomes
        .filter((outcome) => outcome.kind === 'success')
        .map((outcome) => ({...outcome, chance: 100})),
      work: {...event.work, deadline: null},
    }
    const ready = transitionPlayback({amount: 8, kind: 'working', turns: 8}, certain, {
      kind: 'turn',
    })
    expect(transitionPlayback(ready, certain, {kind: 'draw', value: 0.99})).toMatchObject({
      kind: 'finished',
      outcome: 'success',
    })
  })
})
