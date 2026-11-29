import {SETTINGS} from '../settings/current'
import type {GameState, Planet} from '../types'
import {type ColonyTerrain, createColonyTerrain, INLAND_HEIGHT} from './colony-terrain'

const LATITUDE_BANDS = 12
const MERIDIANS = 24
const SAMPLE_MIDPOINT = 0.5

const inlandShare = (terrain: ColonyTerrain): number => {
  if (!terrain.hasOcean) {
    return 1
  }
  let inland = 0
  for (let row = 0; row < LATITUDE_BANDS; row += 1) {
    // Equal steps along the sphere's Y axis give bands of equal surface area.
    const vertical = Math.acos(1 - (2 * row + 1) / LATITUDE_BANDS) / Math.PI
    for (let column = 0; column < MERIDIANS; column += 1) {
      inland += Number(
        terrain.heightAt((column + SAMPLE_MIDPOINT) / MERIDIANS, vertical) > INLAND_HEIGHT,
      )
    }
  }
  return inland / (LATITUDE_BANDS * MERIDIANS)
}

/** Estimates how many districts fit on the share of inland surface reserved for development. */
export const developmentCapacity = (planet: Planet, seed: number, isHome = false): number => {
  const body = planet.formation
  if (body?.kind !== 'rocky' && body?.kind !== 'icy') {
    return planet.maxSpace
  }
  const terrain = createColonyTerrain(planet, seed)
  const {developableInlandShare, earthSurfaceDistricts, homeDevelopableInlandShare} =
    SETTINGS.generation.development
  const developmentShare = isHome ? homeDevelopableInlandShare : developableInlandShare
  return Math.floor(
    body.radius ** 2 * earthSurfaceDistricts * inlandShare(terrain) * developmentShare,
  )
}

/** Updates the undeveloped allowance in a saved journey while preserving its opened districts. */
export const restoreColonyDevelopment = (state: GameState): GameState => ({
  ...state,
  planets: state.planets.map((planet) =>
    planet.colony
      ? {
          ...planet,
          maxSpace: Math.max(
            planet.space,
            developmentCapacity(planet, state.seed, planet.id === state.origin.planet),
          ),
        }
      : planet,
  ),
})

export const restoreHomeDevelopment = (state: GameState): GameState => {
  const home = state.planets.find(({id}) => id === state.origin.planet)
  if (state.galaxy === 'legacy' || home === undefined || !home.colony) {
    return state
  }
  const maxSpace = developmentCapacity(home, state.seed, true)
  return maxSpace > home.maxSpace
    ? {
        ...state,
        planets: state.planets.map((planet) => (planet === home ? {...planet, maxSpace} : planet)),
      }
    : state
}
