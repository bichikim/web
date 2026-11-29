import {advanceTurn, createGame, planOrder, projectOrders} from '../../engine'
import type {CreateGameOptions} from '../../create'
import {
  findSurvivalDestination,
  survivalEnergySource,
} from '../../generation/find-survival-destination'
import type {ModuleId, Order, Planet} from '../../types'
import {journeyCommand} from '../integration/journey-commands'
import {FACILITIES} from '../../catalog'
import {availableResource, cargoCapacity} from '../../state'
import {maxOrderAmount} from '../../order-amount'
import {stationId} from '../../orbital-station'

const TURN_LIMIT = 70
const CONTINUATION_TURNS = 100
const FOOD_TARGET = 42
const SETTLEMENT_METAL = 40
const SOURCE_RESERVE = 8
const SUPPLIES = {alloy: 12, consumables: 22, 'energy-source': 38, food: 55, metal: 60}
const createJourney = (options: CreateGameOptions) => {
  let state = createGame(options)
  let lastOrder: Order | undefined
  const order = (command: Order) => {
    const result = planOrder(state, command)
    if (!result.ok) {
      throw new Error(
        JSON.stringify({
          bases: state.planets.filter((planet) => planet.colony),
          cargo: state.cargo,
          command,
          energy: state.energy,
          options,
          reason: result.reason,
          turn: state.turn,
        }),
      )
    }
    journeyCommand(projectOrders(state), command)
    ;({state} = result)
    lastOrder = command
  }
  const turn = () => {
    state = advanceTurn(state)
    if (state.phase === 'lost') {
      throw new Error(
        JSON.stringify({
          bases: state.planets.filter((planet) => planet.colony),
          cargo: state.cargo,
          crafts: state.crafts,
          energy: state.energy,
          lastOrder,
          location: state.location,
          options,
          turn: state.turn,
        }),
      )
    }
  }
  const until = (finished: () => boolean) => {
    for (let count = 0; !finished() && count < TURN_LIMIT; count += 1) {
      turn()
    }
    if (!finished()) {
      throw new Error(JSON.stringify({options, stalled: state.location, turn: state.turn}))
    }
  }
  const toggle = (module: ModuleId, enabled: boolean) => {
    if (state.paused.includes(module) === enabled) {
      order({enabled, module, type: 'toggle-module'})
    }
  }
  return {order, state: () => state, toggle, turn, until}
}
type Journey = ReturnType<typeof createJourney>

const prepare = (journey: Journey, target: Planet) => {
  const {order, turn, until, state} = journey
  order({type: 'mothership'})
  turn()
  turn()
  order({
    amount: 60,
    direction: 'to-ship',
    planet: state().origin.planet,
    resource: 'population',
    type: 'transfer',
  })
  const station = stationId(state().origin.planet)
  for (const module of ['battery', 'solar', 'observatory', 'hangar', 'exploration'] as const) {
    order({module, type: 'module'})
    turn()
    until(() => (state().constructionJobs?.length ?? 0) === 0)
    if (module === 'observatory') {
      order({amount: 12, target: target.system, type: 'route'})
    }
    if (module === 'hangar') {
      order({planet: station, role: 'scout', type: 'craft'})
    }
  }
  until(() => state().crafts.some((craft) => craft.role === 'scout'))
  order({planet: station, role: 'miner', type: 'craft'})
  until(() => state().crafts.some((craft) => craft.role === 'miner'))
  const loads = [
    ['metal', SUPPLIES.metal],
    ['alloy', SUPPLIES.alloy],
    ['consumables', SUPPLIES.consumables],
    ['energy-source', SUPPLIES['energy-source']],
  ] as const
  for (const [resource, amount] of loads) {
    order({amount, direction: 'to-ship', planet: state().origin.planet, resource, type: 'transfer'})
  }
  const hold = cargoCapacity(state()) - loads.reduce((total, [, amount]) => total + amount, 0)
  const food = Math.min(SUPPLIES.food, hold, Math.floor(state().planets[0].warehouse.food))
  if (food > 0) {
    order({
      amount: food,
      direction: 'to-ship',
      planet: state().origin.planet,
      resource: 'food',
      type: 'transfer',
    })
  }
}

const harvest = (
  journey: Journey,
  planet: Planet,
  job: 'food' | 'energy-source' | 'metal',
  finished: () => boolean,
) => {
  const {order, turn, until, state} = journey
  if (finished()) {
    return
  }
  const miner = state().crafts.find((craft) => craft.role === 'miner')!.id
  order({
    allocation: 12,
    crafts: [miner],
    job,
    partial: false,
    planet: planet.id,
    sustainable: true,
    type: 'send',
  })
  until(finished)
  order({craft: miner, type: 'return'})
  turn()
  until(() => state().crafts.find((craft) => craft.id === miner)!.status === 'docked')
}

const travel = (journey: Journey, target: Planet) => {
  const {order, turn, until, toggle, state} = journey
  if (state().turn > state().homeDeadline) {
    throw new Error('Missed departure window')
  }
  order({force: false, target: target.system, type: 'warp'})
  turn()
  until(() => state().location.kind !== 'warp')
  if (state().event !== null) {
    order({choice: 'leave', type: 'respond'})
  }
  toggle('observatory', false)
  const {location} = state()
  if (location.kind !== 'orbit' || location.planet !== target.id) {
    const move = {amount: 12, planet: target.id, type: 'move'} as const
    order({...move, amount: Math.min(move.amount, maxOrderAmount(state(), move))})
    turn()
    until(() => state().location.kind === 'orbit')
  }
  order({
    crafts: [state().crafts[0].id],
    job: 'survey',
    partial: false,
    planet: target.id,
    sustainable: true,
    type: 'send',
  })
  turn()
  until(() => state().crafts[0].status === 'docked')
}

const prepareSettlement = (journey: Journey, target: Planet) => {
  const {state} = journey
  const cost =
    SETTLEMENT_METAL + (FACILITIES.farm.cost.metal ?? 0) + (FACILITIES.solar.cost.metal ?? 0)
  harvest(journey, target, 'food', () => state().cargo.food >= FOOD_TARGET)
  harvest(journey, target, 'metal', () => availableResource(state(), 'metal') >= cost)
  const energySource = survivalEnergySource(target, state().planets)
  if (energySource !== undefined) {
    harvest(
      journey,
      energySource,
      'energy-source',
      () => state().cargo['energy-source'] >= SOURCE_RESERVE,
    )
  }
  harvest(journey, target, 'food', () => state().cargo.food >= FOOD_TARGET)
}

const settle = (journey: Journey, target: Planet) => {
  const {order, turn, toggle, state} = journey
  prepareSettlement(journey, target)
  order({planet: target.id, population: 30, type: 'settle'})
  turn()
  const baseAtTurn = () => state().planets.find((planet) => planet.id === target.id)!
  order({facility: 'farm', planet: target.id, type: 'facility'})
  journey.until(() => baseAtTurn().buildings.some((building) => building.kind === 'farm'))
  order({facility: 'solar', planet: target.id, type: 'facility'})
  journey.until(() => baseAtTurn().buildings.some((building) => building.kind === 'solar'))
  const refreshed = baseAtTurn()
  const generator = refreshed.buildings.find((building) => building.kind === 'generator')!
  order({
    action: 'disable',
    building: generator.id,
    planet: target.id,
    type: 'manage-facility',
  })
  toggle('reactor', false)
  turn()
  for (let index = 0; index < CONTINUATION_TURNS; index += 1) {
    turn()
  }
}

/** Exercises the guaranteed route exclusively through player commands, without modifying world state. */
export const playSurvivalJourney = (options: CreateGameOptions, destination?: Planet) => {
  const journey = createJourney(options)
  const initial = journey.state()
  const target = destination ?? findSurvivalDestination(initial, initial.origin.system)
  if (target === undefined) {
    throw new Error('New game has no survival destination')
  }
  prepare(journey, target)
  travel(journey, target)
  settle(journey, target)
  return {initial, state: journey.state(), target}
}
