import {BALANCE} from './balance'
import {shipWorkEnergy} from './order-energy'
import {SETTINGS} from './settings/current'
import {RESEARCH} from './catalog'
import {harvestFlow} from './harvest-amount'
import {routeBetween} from './routes'
import {cruiseAllocation} from './cruise-distance'
import type {Craft, GameState, GroundConstruction, Order} from './types'
import {stationId} from './orbital-station'

export interface TaskProgress {
  readonly id: string
  readonly order: Order
  readonly prefix?: string
  readonly energy: number
  readonly progress: number
  readonly required: number
}
const groundTaskOrder = (job: GroundConstruction, planet: string): Order => {
  switch (job.kind) {
    case 'station':
      return {planet, type: 'station'}
    case 'craft':
      return {planet: stationId(planet), role: job.role, type: 'craft'}
    case 'facility': {
      const target = job.facility === 'shipyard' ? stationId(planet) : planet
      return job.building === undefined
        ? {facility: job.facility, planet: target, type: 'facility'}
        : {action: 'upgrade', building: job.building, planet: target, type: 'manage-facility'}
    }
  }
}
const developmentTasks = (state: GameState): TaskProgress[] => {
  const tasks: TaskProgress[] = []
  if (state.mothership.kind === 'building') {
    tasks.push({
      ...state.mothership,
      energy: SETTINGS.mothershipBuild.energyPerTurn,
      id: 'mothership',
      order: {
        planet: state.location.kind === 'orbit' ? stationId(state.location.planet) : undefined,
        type: 'mothership',
      },
    })
  }
  const constructions = [
    ...(state.construction === null
      ? []
      : [{...state.construction, id: 'construction', upgrade: undefined}]),
    ...(state.constructionJobs ?? []),
  ]
  for (const {id, module, progress, required, upgrade} of constructions) {
    tasks.push({
      energy: shipWorkEnergy(module),
      id,
      order:
        module === 'scout' || module === 'miner'
          ? {role: module, type: 'craft'}
          : module === 'mothership'
            ? {fromShip: true, type: 'mothership'}
            : {module, slot: upgrade, type: 'module'},
      progress,
      required,
    })
  }
  for (const planet of state.planets) {
    for (const job of planet.groundConstruction ?? []) {
      tasks.push({
        energy: job.kind === 'craft' ? BALANCE.workEnergy : SETTINGS.development.facilityEnergy,
        id: job.id,
        order: groundTaskOrder(job, planet.id),
        progress: job.progress,
        required: job.required,
      })
    }
  }
  const {active, completed, progress} = state.research
  if (active !== null && !completed.includes(active)) {
    tasks.push({
      energy: 0,
      id: `research:${active}`,
      order: {research: active, type: 'research'},
      progress: progress[active],
      required: RESEARCH[active].required,
    })
  }
  return tasks
}
const navigationTasks = (state: GameState): TaskProgress[] => {
  const {location, routeTask} = state
  switch (location.kind) {
    case 'orbit': {
      const route =
        routeTask === null ? undefined : routeBetween(state, location.system, routeTask.target)
      return routeTask === null || route === undefined
        ? []
        : [
            {
              energy: Math.min(routeTask.allocation, state.energy),
              id: `route:${routeTask.target}`,
              order: {
                amount: routeTask.allocation,
                target: routeTask.target,
                type: 'route',
              },
              progress: route.progress,
              required: route.required,
            },
          ]
    }
    case 'warp':
      return [
        {
          energy: 0,
          id: 'travel',
          order: {force: !location.surveyed, target: location.to, type: 'warp'},
          progress: -location.remaining,
          required: 0,
        },
      ]
    case 'cruise':
      return [
        {
          energy: Math.min(cruiseAllocation(state), state.energy),
          id: 'travel',
          order: {
            amount: location.allocation,
            planet: location.target,
            type: 'move',
          },
          progress: -location.distance,
          required: 0,
        },
      ]
  }
}
const trainingTasks = (state: GameState): TaskProgress[] =>
  state.training === null
    ? []
    : [
        {
          ...state.training,
          energy: 0,
          id: 'training:ship',
          order: {...state.training, type: 'train'},
        },
      ]
const craftTask = (state: GameState, craft: Craft): TaskProgress[] => {
  const id = `craft:${craft.id}:${craft.status}`
  switch (craft.status) {
    case 'docked':
    case 'abandoned':
      return []
    case 'outbound':
    case 'returning':
      return [
        {
          energy: BALANCE.travelEnergy,
          id,
          order:
            craft.status === 'returning'
              ? {craft: craft.id, type: 'return'}
              : {
                  allocation: craft.allocation,
                  crafts: [craft.id],
                  job: craft.job ?? 'survey',
                  partial: false,
                  planet: craft.planet ?? '',
                  sustainable: craft.sustainable,
                  type: 'send',
                },
          prefix: craft.status === 'outbound' ? '이동 · ' : '',
          progress: -craft.remaining,
          required: 0,
        },
      ]
    case 'working': {
      const planet = state.planets.find((entry) => entry.id === craft.planet)
      if (planet === undefined || craft.job === null) {
        return []
      }
      const flow = harvestFlow({...craft, energy: BALANCE.vesselEnergy}, planet)
      return [
        {
          energy: craft.job === 'survey' ? BALANCE.scoutEnergy : (flow?.consumed.energy ?? 0),
          id,
          order: {
            allocation: craft.allocation,
            crafts: [craft.id],
            job: craft.job,
            partial: false,
            planet: planet.id,
            sustainable: craft.sustainable,
            type: 'send',
          },
          progress: 0,
          required: craft.job === 'survey' ? 1 : 0,
        },
      ]
    }
  }
}
export const taskProgress = (state: GameState): TaskProgress[] => [
  ...developmentTasks(state),
  ...navigationTasks(state),
  ...trainingTasks(state),
  ...state.crafts.flatMap((craft) => craftTask(state, craft)),
]
