import {type Container, Graphics} from 'pixi.js'
import {type OrbitPosition, SYSTEM_CENTER} from '../game/generation/layout'
import {settlementStatus} from '../game/settlement-status'
import type {Planet} from '../game/types'
import {createChartLabel, systemLabelStyle} from './chart-label'
import type {SurfacePoint} from './surface-light'
import {drawHomeDebris} from './home-rupture'
import {drawPlanetSurface, type SurfaceStyle} from './planet-surface'

const ORBIT_COLOR = 0x727b78
const PLANET_LABEL_OFFSET = 12
const SETTLEMENT_LABELS = {
  colony: {kind: '식민지', marker: 'filled'},
  outpost: {kind: '준식민지', marker: 'hollow'},
  unsettled: undefined,
} as const

export const createSystemPlanetLabel = (
  {planet, radius, x, y}: OrbitPosition,
  selected: boolean,
  turn: number,
): Container | undefined => {
  if (planet.satellite !== undefined && !selected && !planet.colony) {
    return undefined
  }
  const settlement = SETTLEMENT_LABELS[settlementStatus(planet, turn)]
  const name = settlement === undefined ? planet.name : `${planet.name} · ${settlement.kind}`
  const left = x < SYSTEM_CENTER.x
  const nameplate = createChartLabel(name, {
    ...systemLabelStyle(selected, settlement === undefined ? 'neutral' : 'owned'),
    align: left ? 'right' : 'left',
    marker: settlement?.marker,
  })
  nameplate.position.set(x + (left ? -radius : radius), y)
  const bounds = nameplate.getLocalBounds()
  nameplate.pivot.set(
    left ? PLANET_LABEL_OFFSET : -PLANET_LABEL_OFFSET,
    bounds.y + bounds.height / 2,
  )
  return nameplate
}

export const createSystemPlanetGlyph = (
  planet: Planet,
  style: SurfaceStyle,
  ruptured: boolean,
): Graphics => {
  const graphic = new Graphics({label: planet.id})
  if (ruptured) {
    drawHomeDebris(graphic, style, planet.radius)
  } else {
    drawPlanetSurface(graphic, planet, style)
  }
  return graphic
}

export const drawOrbit = (
  layer: Container,
  center: SurfacePoint,
  distance: number,
  alpha: number,
) =>
  layer.addChild(
    new Graphics().circle(center.x, center.y, distance).stroke({
      alpha,
      color: ORBIT_COLOR,
      pixelLine: true,
      width: 1,
    }),
  )
