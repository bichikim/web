import {BALANCE} from './balance'
import {type Conversion, CONVERSIONS} from './core/resources'
import {type ProductionResult, resolveProduction} from './core/resolve-production'
import {freeCrew} from './crew-professions'
import {
  availableResource,
  cargoCapacity,
  cargoSpace,
  operating,
  populationCapacity,
  spendResources,
} from './state'
import {MODULES} from './catalog'
import {naturalFoodChange} from './natural-food-change'
import {commanderMultiplier} from './commanders'
import {mothershipId} from './mothership-fleet'
import {type GameDraft, type GameState, RESOURCE_IDS, type Resources} from './types'

const PROCESSORS = [
  {module: 'hydroponics', recipe: 'cultivate'},
  {module: 'foundry', recipe: 'smelt'},
  {module: 'workshop', recipe: 'manufacture'},
  {module: 'cloning', recipe: 'clone'},
  {module: 'fertility', recipe: 'fertilize'},
] as const
import {SETTINGS} from './settings/current'
/** Onboard equipment's fixed operating power is paid exactly once during energy preparation. */
export const shipProduction = (state: GameState): ProductionResult => {
  if (state.mothership.kind !== 'ready' || state.hull <= 0) {
    return resolveProduction({}, [])
  }
  const room = Math.max(
    0,
    populationCapacity(state) - state.population - state.children - state.recoveryProgress,
  )
  const active = PROCESSORS.filter(
    (entry) =>
      operating(state, entry.module) &&
      (!('population' in CONVERSIONS[entry.recipe].outputs) ||
        (state.population + state.children > 0 && room > 0)),
  )
  const needed = active.reduce(
    (sum, entry) =>
      sum +
      state.modules[entry.module] *
        (MODULES[entry.module].personnel ?? SETTINGS.operations.modulePersonnel),
    0,
  )
  const workforce = needed > 0 ? Math.min(1, freeCrew(state, 'worker') / needed) : 0
  const births = active.reduce((sum, entry) => {
    const conversion: Conversion = CONVERSIONS[entry.recipe]
    return sum + (conversion.outputs.population ?? 0) * state.modules[entry.module] * workforce
  }, 0)
  const recoveryRatio = births > 0 ? Math.min(1, room / births) : 1
  const stock = Object.fromEntries(RESOURCE_IDS.map((id) => [id, availableResource(state, id)]))
  const growth = Math.max(
    0,
    naturalFoodChange({
      deposits: {food: state.garden},
      naturalFood: {
        capacity: state.modules.hydroponics * BALANCE.gardenCapacity,
        minimum: state.modules.hydroponics * BALANCE.gardenMinimum,
      },
      regeneration: state.modules.hydroponics * BALANCE.gardenGrowth,
    }),
  )
  const inventory = {
    ...stock,
    energy: 0,
    'food-source': state.sources.food + Math.min(state.garden, growth),
  }
  const requests = active.map((entry) => {
    const base: Conversion = CONVERSIONS[entry.recipe]
    const bonus =
      entry.module === 'hydroponics' && state.upgrades.includes('cultivation')
        ? BALANCE.upgradedFarmBonus
        : 0
    const conversion: Conversion = {
      ...base,
      inputs: {
        ...base.inputs,
        energy: 0,
        ...(bonus > 0 ? {'food-source': (base.inputs['food-source'] ?? 0) + bonus} : {}),
      },
      outputs: {
        ...base.outputs,
        ...(bonus > 0 ? {food: (base.outputs.food ?? 0) + bonus} : {}),
        ...(base.outputs.consumables === undefined
          ? {}
          : {
              consumables:
                base.outputs.consumables *
                commanderMultiplier(state, 'economy', mothershipId(state)),
            }),
      },
    }
    const work =
      state.modules[entry.module] *
      workforce *
      ((base.outputs.population ?? 0) > 0 ? recoveryRatio : 1)
    return {conversion, id: entry.module, work}
  })
  const planned = resolveProduction(inventory, requests)
  const output = RESOURCE_IDS.reduce(
    (sum, id) => sum + planned.flows.reduce((total, flow) => total + (flow.produced[id] ?? 0), 0),
    0,
  )
  const localUsed =
    RESOURCE_IDS.reduce(
      (sum, id) =>
        sum +
        Math.min(
          state.cargo[id],
          planned.flows.reduce((total, flow) => total + (flow.consumed[id] ?? 0), 0),
        ),
      0,
    ) +
    Math.min(
      state.sources.food,
      planned.flows.reduce((sum, flow) => sum + (flow.consumed['food-source'] ?? 0), 0),
    )
  const gain = output - localUsed
  const ratio =
    gain > 0 ? Math.min(1, Math.max(0, cargoCapacity(state) - cargoSpace(state)) / gain) : 1
  return ratio < 1
    ? resolveProduction(
        inventory,
        requests.map((request, index) => ({...request, work: planned.flows[index].work * ratio})),
      )
    : planned
}
export const applyShipProduction = (state: GameDraft, result: ProductionResult): void => {
  const consumed = {...state.cargo}
  for (const id of RESOURCE_IDS) {
    consumed[id] = result.flows.reduce((sum, flow) => sum + (flow.consumed[id] ?? 0), 0)
  }
  if (!spendResources(state, consumed)) {
    return
  }
  for (const id of RESOURCE_IDS) {
    state.cargo[id] += result.flows.reduce((sum, flow) => sum + (flow.produced[id] ?? 0), 0)
  }
  const food = result.flows.reduce((sum, flow) => sum + (flow.consumed['food-source'] ?? 0), 0)
  const recovered = Math.min(state.sources.food, food)
  state.sources.food -= recovered
  state.garden = Math.max(0, state.garden - (food - recovered))
  const progress =
    state.recoveryProgress +
    result.flows.reduce((sum, flow) => sum + (flow.produced.population ?? 0), 0)
  const births = Math.min(
    Math.floor(progress),
    Math.max(0, populationCapacity(state) - state.population - state.children),
  )
  state.recoveryProgress = progress - births
  state.children += births
}
