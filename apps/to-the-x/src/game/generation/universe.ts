import type {Star, SystemId} from '../types'
import {layoutSystemPlanets} from './system-layout'
import {generateSystemStar} from './system-star'
import {generateAsteroidBelts} from './asteroid-belts'
import {type PlanetaryHost, planetaryHosts} from './planetary-hosts'
import {generatePlanetaryDisk} from './planetary-disk'
import {generateSatellites} from './satellites'
const generateHost = (seed: number, system: SystemId, host: PlanetaryHost) => {
  const {star, disk} = host
  const {planets, remainingSolids} = generatePlanetaryDisk(seed, star, disk)
  const moons = generateSatellites(seed, star, planets, remainingSolids)
  const bodies = [...planets, ...moons]
  const moonSolids = moons.reduce((sum, moon) => sum + moon.formation!.coreMass!, 0)
  const belts = generateAsteroidBelts(seed, star, bodies, {
    disk,
    remainingSolids: remainingSolids - moonSolids,
  })
  return [...bodies, ...belts].map((planet) => ({
    ...planet,
    ...(host.id === undefined ? {} : {host: host.id}),
    system,
  }))
}
/** Generates a supported new system independently of discovery order; previously observed stars retain their physical data. */
export const generateSystem = (seed: number, system: SystemId, observed?: Star) => {
  const star = observed ?? generateSystemStar(seed, system)
  const formationSeed = star.formationSeed ?? seed
  const bodies = planetaryHosts(formationSeed, star).flatMap((host) =>
    generateHost(formationSeed, system, host),
  )
  return {
    planets: layoutSystemPlanets({planets: bodies, seed, stars: [star]}, system).map(
      ({planet, x, y}) => ({...planet, x, y}),
    ),
    star,
  }
}
