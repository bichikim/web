import {FACILITIES} from '../game/catalog'
import {surfaceBuildings} from '../game/orbital-station'
import type {Planet} from '../game/types'
import {type ColonyCell, colonyGrid, type GlobeDirection} from './colony-grid'
import {COAST_HEIGHT, type ColonyTerrain, INLAND_HEIGHT} from '../game/generation/colony-terrain'

/* eslint-disable no-magic-numbers -- Terrain thresholds and grid detail are visual parameters. */
const CELLS_PER_DISTRICT = 4
const FRONT = {x: 0, y: 0.06, z: 1}

export interface ColonyPlot {
  readonly cell: ColonyCell
  readonly district?: number
  readonly building?: string
}

const distance = (first: GlobeDirection, second: GlobeDirection) =>
  (first.x - second.x) ** 2 + (first.y - second.y) ** 2 + (first.z - second.z) ** 2

const canDevelop = (cell: ColonyCell, terrain: ColonyTerrain): boolean => {
  if (cell.corners.length !== 6) {
    return false
  }
  const heights = [cell.center, ...cell.corners].map(({x, y, z}) =>
    terrain.heightAt((Math.atan2(z, x) / (2 * Math.PI) + 1) % 1, Math.acos(y) / Math.PI),
  )
  const low = Math.min(...heights)
  return (
    (!terrain.hasOcean || (heights[0] > INLAND_HEIGHT && low > COAST_HEIGHT)) &&
    Math.max(...heights) - low < 0.9
  )
}

const districtSeed = (eligible: readonly ColonyCell[], capacity: number): GlobeDirection =>
  eligible.reduce<{readonly point: GlobeDirection; readonly count: number}>(
    (best, {center}) => {
      const count = Math.min(
        capacity,
        eligible.reduce((count, cell) => count + Number(distance(cell.center, center) < 0.75), 0),
      )
      return count > best.count ||
        (count === best.count && distance(center, FRONT) < distance(best.point, FRONT))
        ? {count, point: center}
        : best
    },
    {count: 0, point: FRONT},
  ).point

const claimDistrict = (
  seed: ColonyCell,
  remaining: ReadonlyMap<number, ColonyCell>,
): ColonyCell[] => {
  const district = new Map([[seed.id, seed]])
  while (district.size < CELLS_PER_DISTRICT) {
    const nearby = [...district.values()]
      .flatMap((cell) => cell.neighbors)
      .filter((id) => !district.has(id))
      .map((id) => remaining.get(id))
      .filter((cell) => cell !== undefined)
    const [next] = nearby.sort(
      (first, second) => distance(first.center, seed.center) - distance(second.center, seed.center),
    )
    if (next === undefined) {
      return []
    }
    district.set(next.id, next)
  }
  return [...district.values()]
}

const plotDistricts = (eligible: readonly ColonyCell[], capacity: number) => {
  const center = districtSeed(eligible, capacity * CELLS_PER_DISTRICT)
  const ordered = [...eligible].sort(
    (first, second) => distance(first.center, center) - distance(second.center, center),
  )
  const remaining = new Map(ordered.map((cell) => [cell.id, cell]))
  const districts: ColonyCell[][] = []
  for (const seed of ordered) {
    if (districts.length >= capacity) {
      return districts
    }
    if (remaining.has(seed.id)) {
      const district = claimDistrict(seed, remaining)
      if (district.length > 0) {
        districts.push(district)
        district.forEach((cell) => remaining.delete(cell.id))
      }
    }
  }
  return districts
}

const connectedRegions = (eligible: readonly ColonyCell[]): ColonyCell[][] => {
  const unvisited = new Map(eligible.map((cell) => [cell.id, cell]))
  const regions: ColonyCell[][] = []
  for (const seed of unvisited.values()) {
    unvisited.delete(seed.id)
    const region = [seed]
    for (const cell of region) {
      for (const id of cell.neighbors) {
        const neighbor = unvisited.get(id)
        if (neighbor !== undefined) {
          unvisited.delete(id)
          region.push(neighbor)
        }
      }
    }
    regions.push(region)
  }
  return regions.sort((first, second) => second.length - first.length)
}

const plotHomeDistricts = (eligible: readonly ColonyCell[], capacity: number): ColonyCell[][] => {
  const regions = connectedRegions(eligible).filter((region) => region.length >= CELLS_PER_DISTRICT)
  const candidates = regions.flatMap((region, index) =>
    plotDistricts(region, capacity).map((district, position) => ({
      district,
      index,
      position,
      // Give larger landmasses more districts while opening each substantial region early.
      weight: (position + 1) / region.length,
    })),
  )
  return candidates
    .sort((first, second) => {
      const firstDistrict = Number(first.position !== 0) - Number(second.position !== 0)
      const majorLand =
        Number(regions[second.index].length >= 8) - Number(regions[first.index].length >= 8)
      return majorLand || firstDistrict || first.weight - second.weight
    })
    .slice(0, capacity)
    .map(({district}) => district)
}

/** Covers the globe with fixed cells and reserves one connected district per developed area unit. */
export const colonyPlots = (
  planet: Pick<Planet, 'buildings' | 'maxSpace' | 'space'>,
  terrain: ColonyTerrain,
  isHome = false,
): readonly ColonyPlot[] => {
  const buildings = surfaceBuildings(planet.buildings).flatMap((building) =>
    Array.from({length: FACILITIES[building.kind].space}, () => building.id),
  )
  const capacity = Math.max(planet.space, planet.maxSpace, buildings.length)
  const plan = (grid: readonly ColonyCell[]) =>
    (isHome ? plotHomeDistricts : plotDistricts)(
      grid.filter((cell) => canDevelop(cell, terrain)),
      capacity,
    )
  const standardGrid = colonyGrid(3)
  const standardDistricts = plan(standardGrid)
  const grid = standardDistricts.length >= capacity ? standardGrid : colonyGrid(4)
  const districts = grid === standardGrid ? standardDistricts : plan(grid)
  const opened = districts.slice(0, Math.max(planet.space, buildings.length))
  const plots = new Map(
    opened.flatMap((cells, district) =>
      cells.map((cell) => [cell.id, {building: buildings[district], cell, district}] as const),
    ),
  )
  return grid.map((cell) => plots.get(cell.id) ?? {cell})
}
