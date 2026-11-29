import {SETTINGS} from './settings/current'
import type {CraftColonyPower} from './craft-supply'
import {groundAvailablePower, groundWorkEnergy, spendGroundWorkPower} from './ground-power'
import {groundProductionSlot, noGroundSlot} from './ground-construction'
import {groundSlotRate} from './production-slots'
import {colonyOutput} from './facilities'
import {newMothership} from './new-mothership'
import {mothershipId, mothershipName} from './mothership-fleet'
import {BALANCE} from './balance'
import {CAUSES, EMPTY_RESOURCES} from './catalog'
import {createCraft} from './crafts'
import {record, spendResources, spendWarehouseResources} from './state'
import {stationHost} from './orbital-station'
import {planetDestroyed} from './planet-disaster'
import type {Failure, GameDraft, GameState} from './types'
export const MOTHERSHIP_BUILD = SETTINGS.mothershipBuild
export const INITIAL_MODULES = {...SETTINGS.initial.mothership.modules, 'construction-yard': 0}
export const homeColony = (state: GameState) =>
  state.planets.find((planet) => planet.id === state.origin.planet)
export const constructionBase = (state: GameState) => {
  const {location} = state
  return location.kind === 'orbit'
    ? state.planets.find(
        (planet) =>
          planet.id === location.planet &&
          planet.colony &&
          (planet.destroyAtTurn === undefined || state.turn <= planet.destroyAtTurn),
      )
    : undefined
}
export const constructionRate = (state: GameState): number => {
  return constructionBase(state) === undefined
    ? state.mothership.kind === 'ready' && state.hull > 0
      ? BALANCE.shipConstructionRate
      : 0
    : BALANCE.groundConstructionRate
}
export const startMothership = (state: GameDraft, planet?: string): Failure | null => {
  const station = planet === undefined ? undefined : stationHost(state, planet)
  const base = planet === undefined ? constructionBase(state) : station
  if (base === undefined || !base.colony || planetDestroyed(base, state.turn)) {
    return 'unavailable'
  }
  const yard = groundProductionSlot(state, base, 'shipyard')
  if (yard === undefined) {
    return noGroundSlot(base, 'shipyard')
  }
  const output = colonyOutput(base).energy
  const power = station === undefined ? groundAvailablePower(state, base, output) : output
  if (power < groundWorkEnergy(state, base) + MOTHERSHIP_BUILD.energyPerTurn) {
    return 'no-energy'
  }
  const construction = {
    kind: 'building' as const,
    progress: 0,
    required: MOTHERSHIP_BUILD.required,
    yard: yard.id,
  }
  const {cost} = MOTHERSHIP_BUILD
  const paid =
    station === undefined
      ? spendResources(state, cost)
      : spendWarehouseResources(station.warehouse, cost)
  if (!paid) {
    return 'no-stock'
  }
  const location = {kind: 'orbit' as const, planet: base.id, system: base.system}
  if (state.mothership.kind !== 'unbuilt') {
    const ship = appendMothership(state)
    ship.energy = output
    ship.location = location
    ship.mothership = construction
    return null
  }
  if (station !== undefined) {
    state.location = location
    state.energy = output
  }
  state.mothership = construction
  record(state, `${base.name} · ${mothershipName(state)} 건조`)
  return null
}
const appendMothership = (state: GameDraft): NonNullable<GameDraft['fleet']>[number] => {
  let sequence = state.nextMothership ?? 2
  const identifiers = new Set([
    mothershipId(state),
    ...(state.fleet ?? []).map((ship) => ship.shipId),
  ])
  while (identifiers.has(`mothership-${sequence}`)) {
    sequence += 1
  }
  const ship = structuredClone(newMothership(state, sequence)) as NonNullable<
    GameDraft['fleet']
  >[number]
  state.fleet ??= []
  state.fleet.push(ship)
  state.nextMothership = sequence + 1
  return ship
}

export const completeOnboardMothership = (state: GameDraft): void => {
  const ship = appendMothership(state)
  commissionMothership(state, ship)
}

export const advanceMothership = (state: GameDraft, power?: CraftColonyPower, fast = false) => {
  if (state.mothership.kind !== 'building' || state.pausedTasks.includes('mothership')) {
    return
  }
  const base = constructionBase(state)
  const {yard} = state.mothership
  const budget = base === undefined ? undefined : power?.get(base.id)
  const rate =
    yard === undefined
      ? constructionRate(state)
      : base === undefined
        ? 0
        : groundSlotRate(base, yard)
  const energy = MOTHERSHIP_BUILD.energyPerTurn
  const yardBudget = yard === undefined ? undefined : budget
  if (
    rate <= 0 ||
    (yardBudget === undefined
      ? state.energy < energy
      : !spendGroundWorkPower(yardBudget, energy, 'local'))
  ) {
    return
  }
  if (yard === undefined && budget !== undefined) {
    budget.energy -= energy
  }
  state.energy = Math.max(0, state.energy - energy)
  state.mothership.progress = fast ? state.mothership.required : state.mothership.progress + rate
  if (state.mothership.progress < state.mothership.required) {
    return
  }
  commissionMothership(state, state)
}

const commissionMothership = (
  state: GameDraft,
  ship: GameDraft | NonNullable<GameDraft['fleet']>[number],
) => {
  ship.mothership = {kind: 'ready'}
  ship.modules = {...INITIAL_MODULES}
  ship.sections = SETTINGS.initial.mothership.sections
  ship.hull = CAUSES[state.cause].hull
  ship.armor = CAUSES[state.cause].armor
  ship.cargo = {...EMPTY_RESOURCES}
  ship.crafts = (['scout', 'miner'] as const).flatMap((role) =>
    Array.from({length: SETTINGS.initial.mothership.crafts[role]}, (_, index) => {
      const prefix = mothershipId(ship) === 'mothership' ? '' : `${mothershipId(ship)}:`
      const name = role === 'scout' ? '탐사선' : '채집선'
      return createCraft(
        `${prefix}${role}-${index + 1}`,
        `${name} ${String(index + 1).padStart(2, '0')}`,
        role,
      )
    }),
  )
  record(state, `${mothershipName(ship)} 완공.`, 'discovery')
}
