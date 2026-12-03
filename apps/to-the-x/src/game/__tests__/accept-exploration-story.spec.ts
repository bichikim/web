import {describe, expect, it, vi} from 'vitest'
import {acceptExplorationStory} from '../accept-exploration-story'
import {explorationFixture} from './fixtures/exploration'
import {decodeSave, encodeSave} from '../save'
describe('acceptExplorationStory', () => {
  it('should persist original prose and accept a story only once for its pending event', () => {
    const {state, event, story} = explorationFixture()
    const next = acceptExplorationStory(state, event.id, story)!
    expect(next).not.toBeNull()
    expect(decodeSave(encodeSave(next))?.explorations?.[0].state).toEqual({kind: 'ready', story})
    expect(acceptExplorationStory(next, event.id, story)).toBeNull()
    expect(state.explorations![0].state.kind).toBe('pending')
  })
  it('should reject changed effect amounts and stale stock context without changing the pending event', () => {
    const {state, event, story} = explorationFixture()
    const changed = structuredClone(story)
    const effect = changed.outcomes[0].effects.find(
      (effect) => effect.kind === 'quantity' && !effect.target.startsWith('resolution:'),
    )!
    if (effect.kind === 'quantity') {
      effect.delta += 1
    }
    expect(acceptExplorationStory(state, event.id, changed)).toBeNull()
    const stale = structuredClone(story)
    stale.context.world.quantities[0].value += 1
    expect(acceptExplorationStory(state, event.id, stale)).toBeNull()
    expect(state.explorations![0].state.kind).toBe('pending')
  })
})

it('should discard an unknown event before reading the supplied story', () => {
  const {state, story} = explorationFixture()
  const read = vi.fn(() => story.story)
  const submission = {...story}
  Object.defineProperty(submission, 'story', {get: read})
  expect(acceptExplorationStory(state, 'missing-event', submission)).toBeNull()
  expect(read).not.toHaveBeenCalled()
})
