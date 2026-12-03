import {mothershipId} from './mothership-fleet'
import {createRandom} from './generation/random'
import {explorationChance} from './generation/exploration'
import {explorationContext} from './exploration-context'
import {completionEffects} from './events/completion-effects'
import type {EventTask} from './events/player-context'
import type {EventEffect} from './events/effect-contract'
import type {ExplorationEvent} from './exploration-contract'
import type {GameDraft} from './types'
const MAXIMUM_GAIN = 3
const RANDOM_RANGE = 0x100000000
const METHODS: readonly EventTask[] = ['research', 'analysis', 'repair', 'transport', 'containment']
const ATMOSPHERIC: readonly EventTask[] = ['research', 'analysis', 'containment']
export const beginExploration = (state: GameDraft, planet: GameDraft['planets'][number]) => {
  if (planet.explorationRoll !== undefined) {
    return
  }
  const random = createRandom(state.seed, `exploration:${planet.id}`)
  const chance = planet.explorationChance ?? explorationChance(state.seed, planet.id)
  const occurred = random() < chance
  planet.explorationChance = chance
  planet.explorationRoll = {occurred, turn: state.turn}
  if (!occurred) {
    return
  }
  const methods =
    planet.formation?.kind === 'gas-giant' || planet.formation?.kind === 'ice-giant'
      ? ATMOSPHERIC
      : METHODS
  const method = methods[Math.floor(random() * methods.length)]
  const {context, player} = explorationContext(state, planet, method)
  const plans: ExplorationEvent['plans'] = ['resolve-1', 'resolve-2'].flatMap((choiceId) =>
    (['success', 'failure'] as const).map((kind) => {
      const targets = context.world.quantities.filter(
        (target) =>
          target.kind === 'stock' &&
          (kind === 'success' ? target.maximum > target.value : target.value > 0),
      )
      const target = targets[Math.floor(random() * targets.length)]
      const bound =
        target === undefined
          ? 0
          : Math.min(
              kind === 'success' ? MAXIMUM_GAIN : 2,
              kind === 'success' ? target.maximum - target.value : target.value,
            )
      const extra: EventEffect[] =
        target === undefined || bound <= 0
          ? []
          : [
              {
                delta: (1 + Math.floor(random() * bound)) * (kind === 'success' ? 1 : -1),
                kind: 'quantity',
                target: target.id,
              },
            ]
      return {
        choiceId: choiceId as 'resolve-1' | 'resolve-2',
        effects: [...completionEffects(context, kind), ...extra],
        kind,
      }
    }),
  )
  const eventSeed = Math.floor(random() * RANDOM_RANGE)
  const outcomeDraw = random()
  state.explorations ??= []
  state.explorations.push({
    context,
    draw: outcomeDraw,
    id: `exploration:${planet.id}`,
    method,
    name: planet.name,
    place:
      planet.belt === undefined
        ? planet.formation?.kind === 'icy'
          ? 'icy'
          : planet.formation?.kind === 'gas-giant' || planet.formation?.kind === 'ice-giant'
            ? 'gas-giant'
            : 'rocky'
        : 'asteroids',
    planet: planet.id,
    plans,
    player,
    seed: eventSeed,
    ship: mothershipId(state),
    state: {kind: 'pending'},
    system: planet.system,
  })
}
