import {BALANCE} from './balance'
import {mothershipId} from './mothership-fleet'
import {groundSlotRate} from './production-slots'
import {activeGroundBuildJobs} from './construction-workforce'
import {colonyOutput} from './facilities'
import {SETTINGS} from './settings/current'
import type {GameState, Planet} from './types'

export interface GroundPowerBudget {
  energy: number
  localPowerReserve?: number
}

export const spendGroundWorkPower = (
  budget: GroundPowerBudget,
  energy: number,
  source: 'local' | 'linked',
): boolean => {
  const reserve = budget.localPowerReserve ?? 0
  const reserved = source === 'local' ? Math.min(energy, reserve) : 0
  if (budget.energy < energy - reserved) {
    return false
  }
  budget.localPowerReserve = reserve - reserved
  budget.energy -= energy - reserved
  return true
}

export const groundAvailablePower = (
  state: GameState,
  planet: Planet,
  power = colonyOutput(planet).energy,
): number =>
  Math.min(
    power,
    ...[state, ...(state.fleet ?? [])]
      .filter(
        (ship) =>
          (ship.mothership.kind !== 'ready' || ship.hull <= 0) &&
          ship.location.kind === 'orbit' &&
          ship.location.planet === planet.id,
      )
      .map((ship) => ship.energy),
  )

export const groundWorkEnergy = (state: GameState, planet: Planet): number => {
  const ships = [state, ...(state.fleet ?? [])]
  const active = new Set(activeGroundBuildJobs(planet).map(({id}) => id))
  const construction = (planet.groundConstruction ?? []).reduce((total, job) => {
    if (state.sharedPausedTasks.includes(job.id)) {
      return total
    }
    if (job.kind !== 'craft') {
      return total + (active.has(job.id) ? SETTINGS.development.facilityEnergy : 0)
    }
    if (groundSlotRate(planet, job.slot) === 0) {
      return total
    }
    const receiver = ships.find((ship) => mothershipId(ship) === job.ship)
    return (
      total +
      (receiver !== undefined &&
      receiver.hull > 0 &&
      receiver.location.kind === 'orbit' &&
      receiver.location.planet === planet.id
        ? BALANCE.workEnergy
        : 0)
    )
  }, 0)
  const constructionShips = ships.filter(
    (ship) =>
      ship.location.kind === 'orbit' &&
      ship.location.planet === planet.id &&
      ship.mothership.kind === 'building' &&
      (ship.mothership.yard === undefined || groundSlotRate(planet, ship.mothership.yard) > 0) &&
      !ship.pausedTasks.includes('mothership'),
  ).length
  return construction + constructionShips * SETTINGS.mothershipBuild.energyPerTurn
}
