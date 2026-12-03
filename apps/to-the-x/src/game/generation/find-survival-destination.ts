import {BALANCE} from '../balance'
import {SETTLEMENT_RULES} from '../settlement-status'
import {FACILITIES} from '../catalog'
import {colonyOutput, createBuildings, initialSettlementSpace, lifeDemand} from '../facilities'
import {naturalFoodChange} from '../natural-food-change'
import type {GalaxySource, Planet, SystemId} from '../types'
import {galaxyCatalog, systemDistance} from './galaxy'
import {GALAXY_FRAME} from './layout'
import {generateSystem} from './universe'
import {developmentCapacity} from './development-area'
import {craftSharingPoint} from '../craft-supply'
import {canExchange} from '../resource-sharing'

import {SETTINGS} from '../settings/current'
const SETTLERS = SETTINGS.generation.start.settlers
const BASE_STARTUP_SOURCE = SETTINGS.generation.start.startupSource
const SETTLEMENT_SPACE = initialSettlementSpace + FACILITIES.farm.space + FACILITIES.solar.space
/** Finds a deposit that can deliver the energy source to a mothership orbiting the settlement. */
export const survivalEnergySource = (target: Planet, planets: readonly Planet[]) =>
  planets.find(
    (source) =>
      source.drones === 'none' &&
      source.deposits['energy-source'] >=
        BALANCE.vesselHold + (source.id === target.id ? BASE_STARTUP_SOURCE : 0) &&
      canExchange(craftSharingPoint(target), craftSharingPoint(source)),
  )
const sustainable = (planet: Planet, seed: number): boolean => {
  if (
    planet.habitat < SETTLEMENT_RULES.minimumHabitat ||
    Math.min(planet.space, developmentCapacity(planet, seed)) < SETTLEMENT_SPACE ||
    planet.years < BALANCE.minimumYears ||
    planet.drones !== 'none' ||
    planet.deposits['energy-source'] < BASE_STARTUP_SOURCE
  ) {
    return false
  }
  const base = {
    ...planet,
    buildings: createBuildings(planet.id, {farm: 1, solar: 1}),
    colony: true,
    population: SETTLERS,
  }
  const output = colonyOutput(base)
  const harvested = output.consumed['food-source'] ?? 0
  const remaining = {
    ...planet,
    deposits: {...planet.deposits, food: planet.deposits.food - harvested},
  }
  return (
    output.active &&
    output.habitat >= SETTLEMENT_RULES.minimumHabitat &&
    output.food >= output.demand + lifeDemand(SETTLERS) &&
    output['energy-source'] === 0 &&
    naturalFoodChange(remaining) >= harvested
  )
}

/** Finds distinct undisclosed systems with renewable food and power; does not alter generated worlds. */
export const findSurvivalDestinations = (
  world: GalaxySource,
  origin: SystemId,
  count: number,
): readonly Planet[] => {
  if (!Number.isInteger(count) || count <= 0) {
    return []
  }
  const catalog = galaxyCatalog(world)
  const marker = catalog.byId.get(origin)
  if (marker === undefined) {
    return []
  }
  const reach = BALANCE.warpRange
  const radius = reach / catalog.lightYearsPerUnit
  const x = marker.x * GALAXY_FRAME.width
  const y = marker.y * GALAXY_FRAME.height
  const neighbors = catalog
    .visible({bottom: y + radius, left: x - radius, right: x + radius, top: y - radius})
    .filter((entry) => entry.id !== origin)
    .map((entry) => ({distance: systemDistance(world, origin, entry.id), system: entry.id}))
    .filter((entry) => entry.distance <= reach)
    .sort((left, right) => left.distance - right.distance)
  const destinations: Planet[] = []
  for (const neighbor of neighbors) {
    const generated = generateSystem(world.seed, neighbor.system)
    const arrivalHost = generated.planets[0]?.host
    const planet = generated.planets.find(
      (candidate) =>
        candidate.host === arrivalHost &&
        sustainable(candidate, world.seed) &&
        survivalEnergySource(candidate, generated.planets) !== undefined,
    )
    if (planet !== undefined) {
      destinations.push(planet)
      if (destinations.length >= count) {
        return destinations
      }
    }
  }
  return destinations
}

/** Nearest guaranteed-capable alternative for callers that need one destination. */
export const findSurvivalDestination = (
  world: GalaxySource,
  origin: SystemId,
): Planet | undefined => findSurvivalDestinations(world, origin, 1)[0]
