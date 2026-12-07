import {ARTIFACT_IDS} from '../../game/events/event-artifacts'
import {CONTEXT_SCALE} from '../../game/events/context-score'
import {EVENT_TASKS, type PlayerContext} from '../../game/events/player-context'
import {createRandom} from '../../game/generation/random'

const OWNED_CHANCE = 0.5
export const randomPlayerContext = (seed: number, previous: PlayerContext): PlayerContext => {
  const random = createRandom(seed, 'event-composition:context:1')
  const artifacts = createRandom(seed, 'event-composition:artifacts:1')
  const score = () =>
    CONTEXT_SCALE.minimum +
    Math.floor(random() * (CONTEXT_SCALE.maximum - CONTEXT_SCALE.minimum + 1))
  const energy = score()
  const facility = score()
  const food = score()
  const personnel = score()
  const research = Object.fromEntries(EVENT_TASKS.map((task) => [task, score()]))
  return {
    ...previous,
    artifacts: ARTIFACT_IDS.filter(() => artifacts() < OWNED_CHANCE).map((id) => ({
      available: true,
      id,
    })),
    current: {energy, facility, food, personnel, research},
  }
}
