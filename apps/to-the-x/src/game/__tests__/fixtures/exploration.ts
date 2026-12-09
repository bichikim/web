import {createGame} from '../../create'
import {copyGame} from '../../state'
import {INITIAL_MODULES} from '../../departure'
import {beginExploration} from '../../begin-exploration'
import {storySchema} from '../../events/story-contract'
const initial = createGame({cause: 'flare', seed: 731})
export const explorationFixture = () => {
  const state = copyGame(initial)
  state.mothership = {kind: 'ready'}
  state.hull = 100
  state.modules = {...INITIAL_MODULES}
  state.disabled = []
  state.energy = 30
  state.cargo = {alloy: 10, consumables: 10, 'energy-source': 10, food: 30, metal: 20, rare: 0}
  const planet = state.planets.find((entry) => entry.id !== state.origin.planet)!
  planet.explorationChance = 1
  beginExploration(state, planet)
  const [event] = state.explorations!
  const prose = {
    choices: [
      {id: 'resolve-1' as const, text: '직접 현장을 조사한다.'},
      {id: 'resolve-2' as const, text: '격리한 표본을 조사한다.'},
      {id: 'ignore' as const, text: '개입하지 않는다.'},
    ],
    outcomes: event.plans.map((plan) => ({
      choiceId: plan.choiceId,
      kind: plan.kind,
      story: plan.kind === 'success' ? '현장의 문제가 해결됐다.' : '현장의 문제를 해결하지 못했다.',
      title: '현장에 남은 기록',
    })),
    story: '탐사 중 신호가 끊겼다.',
    title: '끊어진 신호',
  }
  const story = storySchema.parse({
    ...prose,
    context: event.context,
    id: event.id,
    outcomes: prose.outcomes.map((ending) => ({
      ...ending,
      effects: event.plans.find(
        (plan) => plan.choiceId === ending.choiceId && plan.kind === ending.kind,
      )!.effects,
    })),
  })
  return {event, prose, state, story}
}
