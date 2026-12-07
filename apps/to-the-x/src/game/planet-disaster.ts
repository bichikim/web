import {EMPTY_RESOURCES, EMPTY_SOURCES} from './catalog'
import {SETTINGS} from './settings/current'
import {record} from './state'
import type {Cause, GameDraft, GameState, NaturalFood, Planet} from './types'

interface EffectSchedule {
  readonly startsAtTurn: number
  readonly triggersAtTurn: number
}
interface EcologicalCollapse extends EffectSchedule {
  readonly kind: 'collapse'
  readonly initialFood: NaturalFood
  readonly initialRegeneration: number
}
interface StellarFlare extends EffectSchedule {
  readonly kind: 'flare'
}
export type PlanetDisaster = EcologicalCollapse | StellarFlare
type DraftPlanet = GameDraft['planets'][number]

export const planetDestroyed = (planet: Pick<Planet, 'destroyAtTurn'>, turn: number) =>
  planet.destroyAtTurn !== undefined && turn > planet.destroyAtTurn

export const disasterCountdown = (effect: PlanetDisaster, turn: number): number =>
  Math.max(0, effect.triggersAtTurn - turn + 1)

const rampValue = (from: number, to: number, schedule: EffectSchedule, turn: number) => {
  const duration = Math.max(1, schedule.triggersAtTurn - schedule.startsAtTurn + 1)
  const progress = Math.max(0, Math.min(1, (turn - schedule.startsAtTurn + 1) / duration))
  return Math.floor(from + (to - from) * progress)
}

export const collapseFoodCapacity = (effect: EcologicalCollapse, completedTurn: number): number =>
  rampValue(effect.initialFood.capacity, 0, effect, completedTurn)

export const homeDisaster = (
  planet: Planet,
  cause: Cause,
  deadline: number,
): Pick<Planet, 'disaster' | 'destroyAtTurn'> => {
  const schedule = {startsAtTurn: 1, triggersAtTurn: deadline}
  switch (cause) {
    case 'collapse':
      return {
        destroyAtTurn: undefined,
        disaster: {
          ...schedule,
          initialFood: planet.naturalFood ?? {capacity: planet.deposits.food, minimum: 0},
          initialRegeneration: planet.regeneration,
          kind: cause,
        },
      }
    case 'flare':
      return {destroyAtTurn: deadline, disaster: {...schedule, kind: cause}}
    case 'war':
      return {destroyAtTurn: deadline}
  }
}

const collapseFood = (planet: Planet, effect: EcologicalCollapse, completedTurn: number) => {
  const capacity = collapseFoodCapacity(effect, completedTurn)
  const activated = completedTurn >= effect.triggersAtTurn
  return {
    deposits: {...planet.deposits, food: Math.min(planet.deposits.food, capacity)},
    naturalFood: {
      capacity,
      minimum: Math.min(capacity, rampValue(effect.initialFood.minimum, 0, effect, completedTurn)),
    },
    regeneration: Math.min(
      planet.regeneration,
      rampValue(effect.initialRegeneration, 0, effect, completedTurn),
    ),
    sources: {...planet.sources, food: activated ? 0 : planet.sources.food},
    warehouse: {...planet.warehouse, food: activated ? 0 : planet.warehouse.food},
  }
}

const RUIN: Partial<DraftPlanet> = {
  buildings: [],
  colony: false,
  deposits: {...EMPTY_SOURCES},
  groundConstruction: undefined,
  maxSpace: 0,
  naturalFood: {capacity: 0, minimum: 0},
  orbitalStation: undefined,
  population: 0,
  professions: {crew: 0, researcher: 0, worker: 0},
  regeneration: 0,
  sources: {...EMPTY_SOURCES},
  space: 0,
  warehouse: {...EMPTY_RESOURCES},
}

/** Applies ramps and activation after the turn's local production and work have been resolved. */
export const advancePlanetDisasters = (state: GameDraft): void => {
  for (const planet of state.planets) {
    if (planet.disaster?.kind === 'collapse') {
      Object.assign(planet, collapseFood(planet, planet.disaster, state.turn))
    } else if (planet.destroyAtTurn !== undefined && state.turn >= planet.destroyAtTurn) {
      if (planet.population > 0 && planet.id === state.origin.planet) {
        record(state, '고향의 신호가 끊겼다. 남겨진 인원과 보급을 잃었다.', 'warning')
      }
      Object.assign(planet, structuredClone(RUIN))
    }
  }
}

/** Upgrades a running legacy home countdown while retaining existing inventories and inhabitants. */
export const restoreHomeDisaster = (state: GameState): GameState => {
  const home = state.planets.find(({id}) => id === state.origin.planet)
  if (home === undefined || home.disaster !== undefined || state.cause === 'war') {
    return state
  }
  const deadline =
    state.cause === 'collapse' && state.turn <= state.homeDeadline
      ? SETTINGS.causes.collapse.deadline
      : state.homeDeadline
  return {
    ...state,
    homeDeadline: deadline,
    planets: state.planets.map((planet) => {
      if (planet.id !== home.id) {
        return planet
      }
      const updated = {...planet, ...homeDisaster(planet, state.cause, deadline)}
      if (updated.disaster?.kind === 'collapse' && state.turn > deadline) {
        return {...updated, ...collapseFood(updated, updated.disaster, deadline)}
      }
      return updated.disaster?.kind === 'flare' && state.turn > deadline
        ? {...updated, ...structuredClone(RUIN)}
        : updated
    }),
  }
}
