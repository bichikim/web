import {describe, expect, it} from 'vitest'
import {respondExploration} from '../respond-exploration'
import {acceptExplorationStory} from '../accept-exploration-story'
import {explorationFixture} from './fixtures/exploration'
import {copyGame} from '../state'
import {decodeSave, encodeSave} from '../save'
import {RESOURCE_IDS} from '../types'
const ready = (draw: number) => {
  const fixture = explorationFixture()
  fixture.event.draw = draw
  return {
    ...fixture,
    state: copyGame(acceptExplorationStory(fixture.state, fixture.event.id, fixture.story)!),
  }
}
describe('respondExploration', () => {
  it.each([
    {draw: 0, kind: 'success'},
    {draw: 0.999, kind: 'failure'},
  ] as const)(
    'should apply the fixed $kind effects exactly once and keep the outcome on reload',
    ({draw, kind}) => {
      const {state, event} = ready(draw)
      const before = copyGame(state)
      expect(respondExploration(state, event.id, 'resolve-1', 'preview')).toBeNull()
      expect(state).toEqual(before)
      expect(respondExploration(state, event.id, 'resolve-1', 'commit')).toBeNull()
      const plan = event.plans.find((plan) => plan.choiceId === 'resolve-1' && plan.kind === kind)!
      for (const resource of RESOURCE_IDS) {
        const effect = plan.effects.find(
          (effect) => effect.kind === 'quantity' && effect.target === `stock:${resource}`,
        )
        expect(state.cargo[resource] - before.cargo[resource]).toBe(
          effect?.kind === 'quantity' ? effect.delta : 0,
        )
      }
      const result = copyGame(state)
      expect(respondExploration(state, event.id, 'resolve-1', 'commit')).toBe('unavailable')
      expect(state).toEqual(result)
      expect(decodeSave(encodeSave(state))?.explorations?.[0].state).toEqual(
        state.explorations![0].state,
      )
    },
  )
  it('should ignore without consuming resources or reopening the event', () => {
    const {state, event} = ready(0)
    const cargo = {...state.cargo}
    expect(respondExploration(state, event.id, 'ignore', 'commit')).toBeNull()
    expect(state.cargo).toEqual(cargo)
    expect(state.explorations![0].state).toMatchObject({kind: 'finished', outcome: 'ignore'})
  })
  it('should reject a loss whose stock was spent since generation without applying any partial changes', () => {
    const {state, event} = ready(0.999)
    const loss = event.plans
      .find((plan) => plan.choiceId === 'resolve-1' && plan.kind === 'failure')!
      .effects.find((effect) => effect.kind === 'quantity' && effect.delta < 0)!
    const resource = RESOURCE_IDS.find((resource) => loss.target === `stock:${resource}`)
    if (resource === undefined) {
      state.energy = 0
    } else {
      state.cargo[resource] = 0
    }
    const before = copyGame(state)
    expect(respondExploration(state, event.id, 'resolve-1', 'commit')).toBe('no-stock')
    expect(state).toEqual(before)
  })
})

describe('lost exploration mothership', () => {
  it('should allow ignoring the saved event without applying an action after losing its mothership', () => {
    const {state, event} = ready(0)
    state.hull = 0
    expect(respondExploration(state, event.id, 'resolve-1', 'commit')).toBe('no-mothership')
    expect(respondExploration(state, event.id, 'ignore', 'commit')).toBeNull()
    expect(state.explorations![0].state.kind).toBe('finished')
  })
})
