/** @vitest-environment node */
import {cargoCapacity, totalPopulation} from '../../state'
import {expect, it} from 'vitest'
import {
  advanceTurn,
  createGame,
  decodeSave,
  encodeSave,
  planOrder,
  projectOrders,
} from '../../engine'
import {galaxyCatalog, systemDistance} from '../../generation/galaxy'
import {findSurvivalDestination} from '../../generation/find-survival-destination'
import {insolation} from '../../colony-production'
import {stationId} from '../../orbital-station'
import {maxOrderAmount} from '../../order-amount'
import type {GameState, ModuleId, Order, Planet} from '../../types'
import {journeyCommand} from './journey-commands'
const initial = createGame({cause: 'flare', seed: 731})
const trace: unknown[] = []
const play = (input: GameState) => {
  let state = input
  const order = (command: Order) => {
    const result = planOrder(state, command)
    if (!result.ok) {
      throw new Error(
        JSON.stringify({
          cargo: state.cargo,
          command,
          energy: state.energy,
          reason: result.reason,
          turn: state.turn,
        }),
      )
    }
    const input = journeyCommand(projectOrders(state), command)
    if (process.env.TO_THE_X_TRACE_OUTPUT) {
      trace.push({
        kind: 'order',
        turn: state.turn,
        ...input,
      })
    }
    state = result.state
  }
  const turn = () => {
    state = advanceTurn(state)
    if (process.env.TO_THE_X_TRACE_OUTPUT) {
      trace.push({kind: 'turn', save: encodeSave(state), turn: state.turn})
    }
  }
  const until = (finished: () => boolean, limit = 100) => {
    turn()
    for (let count = 0; count < limit && !finished(); count += 1) {
      turn()
    }
    expect(
      finished(),
      JSON.stringify({
        cargo: state.cargo,
        colonies: state.planets.filter((planet) => planet.colony),
        energy: state.energy,
        phase: state.phase,
        population: totalPopulation(state),
        turn: state.turn,
      }),
    ).toBe(true)
  }
  const toggle = (module: ModuleId, enabled: boolean) => {
    if (state.paused.includes(module) === enabled) {
      order({enabled, module, type: 'toggle-module'})
    }
  }
  return {
    order,
    restore: (snapshot: GameState) => {
      state = snapshot
    },
    state: () => state,
    toggle,
    turn,
    until,
  }
}
type Journey = ReturnType<typeof play>
const prepare = (game: Journey) => {
  const station = stationId(game.state().origin.planet)
  game.order({planet: station, type: 'mothership'})
  game.turn()
  game.turn()
  expect(game.state().mothership.kind).toBe('ready')
  const start = game.state()
  const target = findSurvivalDestination(start, start.origin.system)!.system
  game.order({
    amount: 60,
    direction: 'to-ship',
    planet: game.state().origin.planet,
    resource: 'population',
    type: 'transfer',
  })
  for (const module of ['battery', 'solar', 'observatory', 'hangar'] as const) {
    game.order({module, type: 'module'})
    game.until(() => (game.state().constructionJobs?.length ?? 0) === 0)
    if (module === 'observatory') {
      game.order({amount: 12, target, type: 'route'})
    }
  }
  game.order({module: 'shipyard', type: 'module'})
  game.order({planet: station, role: 'scout', type: 'craft'})
  game.until(
    () =>
      (game.state().constructionJobs?.length ?? 0) === 0 &&
      game.state().crafts.some((craft) => craft.role === 'scout'),
  )
  game.order({module: 'exploration', type: 'module'})
  game.order({role: 'miner', type: 'craft'})
  const loads = [
    ['metal', 60],
    ['alloy', 12],
    ['consumables', 22],
    ['energy-source', 38],
  ] as const
  for (const [resource, amount] of loads) {
    game.order({
      amount,
      direction: 'to-ship',
      planet: start.origin.planet,
      resource,
      type: 'transfer',
    })
  }
  const hold = cargoCapacity(game.state()) - loads.reduce((total, [, amount]) => total + amount, 0)
  const home = game.state().planets.find((planet) => planet.id === start.origin.planet)!
  const food = Math.min(55, hold, Math.floor(home.warehouse.food))
  if (food > 0) {
    game.order({
      amount: food,
      direction: 'to-ship',
      planet: start.origin.planet,
      resource: 'food',
      type: 'transfer',
    })
  }
}
const viable = (planet: Planet) =>
  planet.surveyed &&
  planet.habitat >= 0.7 &&
  planet.regeneration >= 2 &&
  planet.space >= 4 &&
  planet.years >= 1000
const discoverDestination = (game: Journey): Planet => {
  const start = game.state()
  const preferred = findSurvivalDestination(start, start.origin.system)!
  const visited = new Set([start.origin.system])
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const current = game.state()
    const origin =
      current.location.kind === 'orbit' ? current.location.system : current.origin.system
    const [next] = galaxyCatalog(current)
      .systems.filter((star) => !visited.has(star.id) && star.id === preferred.system)
      .sort(
        (first, second) =>
          systemDistance(current, origin, first.id) - systemDistance(current, origin, second.id),
      )
    expect(systemDistance(current, origin, next.id)).toBeLessThan(20)
    expect(game.state().turn).toBeLessThanOrEqual(game.state().homeDeadline)
    game.order({force: false, target: next.id, type: 'warp'})
    game.until(() => game.state().location.kind !== 'warp')
    visited.add(next.id)
    if (game.state().event !== null) {
      game.order({choice: 'leave', type: 'respond'})
    }
    game.turn()
    // Candidate selection uses only the displayed remote observation and orbital data.
    const candidates = game
      .state()
      .planets.filter(
        (planet) =>
          planet.id === preferred.id && planet.habitat >= 0.7 && insolation(planet) >= 0.6,
      )
    for (const candidate of candidates) {
      game.order({
        crafts: [game.state().crafts.find((craft) => craft.role === 'scout')!.id],
        job: 'survey',
        partial: false,
        planet: candidate.id,
        sustainable: true,
        type: 'send',
      })
      game.until(
        () => game.state().crafts.find((craft) => craft.role === 'scout')?.status === 'docked',
      )
      const surveyed = game.state().planets.find((planet) => planet.id === candidate.id)!
      if (viable(surveyed)) {
        return surveyed
      }
    }
  }
  throw new Error('No viable destination found in five surveyed systems')
}
const collect = (game: Journey, planet: string, job: 'food' | 'metal', target: number) => {
  const miner = game.state().crafts.find((craft) => craft.role === 'miner')!.id
  game.order({
    crafts: [miner],
    job,
    partial: false,
    planet,
    sustainable: true,
    type: 'send',
  })
  game.until(() => game.state().cargo[job] >= target)
  game.order({craft: miner, type: 'return'})
  game.until(() => game.state().crafts.find((craft) => craft.id === miner)?.status === 'docked')
}
it('should complete an observed procedural journey and restore its save', async () => {
  const game = play(initial)
  prepare(game)
  const planet = discoverDestination(game).id
  game.toggle('observatory', false)
  game.turn()
  collect(game, planet, 'food', game.state().cargo.food + 1)
  const location = game.state().location
  if (location.kind !== 'orbit' || location.planet !== planet) {
    const move = {amount: 12, planet, type: 'move'} as const
    game.order({...move, amount: Math.min(move.amount, maxOrderAmount(game.state(), move))})
    game.until(() => game.state().location.kind === 'orbit')
  }
  if (game.state().cargo.metal < 73) {
    collect(game, planet, 'metal', 73)
  }
  if (game.state().cargo.food < 56) {
    collect(game, planet, 'food', 56)
  }
  game.order({planet, population: 30, type: 'settle'})
  game.turn()
  const baseAtTurn = () => game.state().planets.find((entry) => entry.id === planet)!
  game.order({facility: 'farm', planet, type: 'facility'})
  game.until(() => baseAtTurn().groundConstruction?.length === 0)
  game.order({facility: 'solar', planet, type: 'facility'})
  game.until(() => baseAtTurn().groundConstruction?.length === 0)
  const base = game.state().planets.find((entry) => entry.id === planet)!
  const generator = base.buildings.find((entry) => entry.kind === 'generator')!
  const restored = decodeSave(encodeSave(game.state()))
  expect(restored).not.toBeNull()
  game.restore(restored!)
  game.order({action: 'disable', building: generator.id, planet, type: 'manage-facility'})
  game.toggle('reactor', false)
  game.order({policy: 'grow', type: 'birth'})
  game.until(() => totalPopulation(game.state()) >= 100)
  for (let turn = 0; turn < 12; turn += 1) {
    game.turn()
  }
  expect(game.state().phase).toBe('journey')
  expect(totalPopulation(game.state())).toBeGreaterThanOrEqual(100)
  expect(game.state().encountered).not.toContain(game.state().candidate)
  if (process.env.TO_THE_X_SAVE_OUTPUT) {
    const fs = await import('node:fs/promises')
    await fs.writeFile(process.env.TO_THE_X_SAVE_OUTPUT, encodeSave(game.state()))
  }
  if (process.env.TO_THE_X_TRACE_OUTPUT) {
    const fs = await import('node:fs/promises')
    await fs.writeFile(process.env.TO_THE_X_TRACE_OUTPUT, JSON.stringify(trace))
  }
}, 15000)
