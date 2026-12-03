/* eslint-disable no-magic-numbers -- Tonal surface bands in chart units, bounded by the planetary disc. */
import type {Graphics} from 'pixi.js'
import type {Planet} from '../game/types'
import {createRandom} from '../game/generation/random'
import type {SurfacePoint} from './surface-light'
import {projectSurfaceBand} from './project-surface-band'
const bandCount = (gaseous: boolean, random: () => number): number => {
  if (random() < (gaseous ? 0.2 : 0.4)) {
    return 0
  }
  return (gaseous ? 2 : 1) + Math.floor(random() * 2)
}
/** Optional ribbons projected over a sphere; cosmetic randomness never advances game randomness. */
export const drawPlanetPattern = (
  graphic: Graphics,
  planet: Planet,
  position: SurfacePoint,
): void => {
  const random = createRandom(0, `pattern:${planet.id}:${planet.name}`)
  const kind = planet.formation?.kind ?? 'rocky'
  const gaseous = kind === 'gas-giant' || kind === 'ice-giant'
  const count = bandCount(gaseous, random)
  const wave = gaseous ? 0 : random() < 0.35 ? 0 : 0.12 + random() * 0.16
  const {radius} = planet
  const width = gaseous ? 0.3 : 0.24
  const shift = (random() - 0.5) * (count === 1 ? 1.3 : 0.65)
  const tilt = (random() < 0.5 ? -1 : 1) * (0.3 + random() * 0.3)
  const angle = (random() - 0.5) * 0.4
  for (let line = 0; line < count; line += 1) {
    const latitude = shift + (line - (count - 1) / 2) * 0.54
    const phase = random() * Math.PI * 2
    const frequency = kind === 'icy' ? 2 : planet.formation?.surface === 'lava' ? 3 : 1
    const polygons = projectSurfaceBand({frequency, latitude, phase, tilt, wave, width})
    for (const polygon of polygons) {
      graphic.poly(
        polygon.flatMap(({x, y}) => [
          position.x + radius * (x * Math.cos(angle) - y * Math.sin(angle)),
          position.y + radius * (x * Math.sin(angle) + y * Math.cos(angle)),
        ]),
      )
    }
    if (polygons.length > 0) {
      graphic.fill({alpha: 0.14, color: line % 2 === 0 ? 0xffffff : 0x000000})
    }
  }
}
