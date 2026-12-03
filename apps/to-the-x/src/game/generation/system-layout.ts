import {type LayoutOptions, layoutPlanets, SYSTEM_CENTER} from './layout'
import {stellarLayout, type StellarLayoutSource} from './stellar-layout'
/** Places each body's orbit around its saved host, with the same geometry for travel and display. */
export const layoutSystemPlanets = (
  world: StellarLayoutSource,
  system: string,
  options: LayoutOptions = {},
) => {
  const planets = world.planets?.filter((planet) => planet.system === system) ?? []
  const stars = stellarLayout(world, system, options)
  return [...new Set(planets.map((planet) => planet.host))].flatMap((host) => {
    const center = stars.find((glyph) => glyph.body.id === host) ?? SYSTEM_CENTER
    const offset = {x: center.x - SYSTEM_CENTER.x, y: center.y - SYSTEM_CENTER.y}
    return layoutPlanets(
      planets.filter((planet) => planet.host === host),
      options,
    ).map((position) => ({
      ...position,
      center: {x: position.center.x + offset.x, y: position.center.y + offset.y},
      x: position.x + offset.x,
      y: position.y + offset.y,
    }))
  })
}
