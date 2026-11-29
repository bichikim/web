import {orderEnergy} from './order-energy'
import {BALANCE} from './balance'
import {BOARDING, COLONISTS, freeCrew} from './crew-professions'
import {transferPopulation} from './core/transfer-population'
import {trainingConversion} from './core/resources'
import {
  cargoCapacity,
  cargoSpace,
  nearbyBases,
  operating,
  populationCapacity,
  spendEnergy,
} from './state'
import type {Failure, GameDraft, Order} from './types'
export const startTraining = (
  state: GameDraft,
  order: Extract<
    Order,
    {
      type: 'train'
    }
  >,
): Failure | null => {
  if (!operating(state, 'academy')) {
    return 'unavailable'
  }
  if (state.training !== null) {
    return 'busy'
  }
  if (order.source === order.target) {
    return 'completed'
  }
  if (
    state.location.kind === 'warp' &&
    order.source === 'crew' &&
    freeCrew(state, 'crew') - order.amount < BALANCE.crewMinimum
  ) {
    return 'population'
  }
  if (
    order.amount > state.modules.academy * BALANCE.trainingCapacity ||
    freeCrew(state, order.source) < order.amount
  ) {
    return 'population'
  }
  if (!spendEnergy(state, orderEnergy(state, order).immediate)) {
    return 'no-energy'
  }
  state.training = {
    amount: order.amount,
    progress: 0,
    required: trainingConversion(order.source, order.target).turns,
    source: order.source,
    target: order.target,
  }
  return null
}
export const transferResources = (
  state: GameDraft,
  order: Extract<
    Order,
    {
      type: 'transfer'
    }
  >,
): Failure | null => {
  const base = nearbyBases(state).find((planet) => planet.id === order.planet)
  const planet = state.planets.find((entry) => entry.id === base?.id)
  if (planet === undefined || order.resource === 'rare') {
    return 'unavailable'
  }
  const boarding = order.direction === 'to-ship'
  if (order.resource === 'population') {
    if (boarding && state.population + state.children + order.amount > populationCapacity(state)) {
      return 'capacity'
    }
    const people = transferPopulation(
      boarding ? planet : state,
      order.amount,
      boarding ? BOARDING : COLONISTS,
      boarding ? {} : {crew: BALANCE.crewMinimum},
    )
    if (people === null) {
      return 'population'
    }
    if (!spendEnergy(state, orderEnergy(state, order).immediate)) {
      return 'no-energy'
    }
    const from = boarding ? planet : state
    const to = boarding ? state : planet
    from.population = people.remaining.population
    from.professions = {...people.remaining.professions}
    to.population += people.moved.population
    if (boarding) {
      to.professions = {
        crew: to.professions.crew + people.moved.professions.crew,
        researcher: to.professions.researcher + people.moved.professions.researcher,
        worker: to.professions.worker + people.moved.professions.worker,
      }
    }
    return null
  }
  const from = boarding ? planet.warehouse : state.cargo
  const to = boarding ? state.cargo : planet.warehouse
  if (from[order.resource] < order.amount) {
    return 'no-stock'
  }
  if (boarding && cargoSpace(state) + order.amount > cargoCapacity(state)) {
    return 'capacity'
  }
  if (!spendEnergy(state, orderEnergy(state, order).immediate)) {
    return 'no-energy'
  }
  from[order.resource] -= order.amount
  to[order.resource] += order.amount
  return null
}
