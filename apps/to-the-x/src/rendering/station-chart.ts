import {type Container, Graphics, type GraphicsContext} from 'pixi.js'
import type {OrbitPosition} from '../game/generation/layout'
import {siteBuildings, stationId, stationName} from '../game/orbital-station'
import {bindChartTarget as hit} from './bind-chart-target'
import type {ChartOptions} from './chart'
import {createChartLabel, systemLabelStyle} from './chart-label'
import {ChartSelectionOutline} from './chart-selection-outline'
import {stationGlyph} from './station-glyph'
import {drawOrbit} from './system-body'

/* eslint-disable no-magic-numbers -- The station indicator uses fixed drawing dimensions. */
interface StationLayers {
  readonly bodies: Container
  readonly labels: Container
  readonly orbits: Container
}
const STATION_OFFSET = 18
const CIRCLE_SECTORS = 6
const CLOCKWISE_OFFSET = (2 * Math.PI) / CIRCLE_SECTORS
const ANGLES = [-CLOCKWISE_OFFSET, -Math.PI / 2, 0, Math.PI / 2, Math.PI]
const MAX_STATION_RADIUS = 1.65
const SATELLITE_RADIUS_RATIO = 0.65

export const stationRadius = (bodies: readonly OrbitPosition[]): number =>
  Math.min(
    MAX_STATION_RADIUS,
    ...bodies.flatMap(({planet, radius}) =>
      planet.satellite === undefined ? [] : [radius * SATELLITE_RADIUS_RATIO],
    ),
  )

export const stationPosition = (
  host: OrbitPosition,
  bodies: readonly OrbitPosition[],
  radius: number,
) => {
  const distance = host.radius + STATION_OFFSET
  const candidates = ANGLES.map((angle) => ({
    x: host.x + distance * Math.cos(angle),
    y: host.y + distance * Math.sin(angle),
  }))
  return (
    candidates.find(({x, y}) =>
      bodies.every(
        (body) =>
          body.planet.belt !== undefined ||
          Math.hypot(body.x - x, body.y - y) > body.radius + radius,
      ),
    ) ?? candidates[0]
  )
}

export const drawStations = (
  {bodies, labels, orbits}: StationLayers,
  options: ChartOptions,
  positions: readonly OrbitPosition[],
) => {
  const hosts = positions.filter(({planet}) => planet.orbitalStation)
  if (hosts.length === 0) {
    return
  }
  const radius = stationRadius(positions)
  const glyphs = new Map<number, GraphicsContext>()
  bodies.once('destroyed', () => glyphs.forEach((glyph) => glyph.destroy()))
  for (const host of hosts) {
    const id = stationId(host.planet.id)
    const {x, y} = stationPosition(host, positions, radius)
    const selected = options.selection === id
    drawOrbit(orbits, host, Math.hypot(x - host.x, y - host.y), 0.16)
    const modules = siteBuildings(host.planet, id).length
    const context = glyphs.get(modules) ?? stationGlyph(radius, modules)
    glyphs.set(modules, context)
    const graphic = new Graphics({context, label: id})
    graphic.position.set(x, y)
    bodies.addChild(graphic)
    hit(graphic, id, options, 1)
    const name = createChartLabel(stationName(host.planet), {
      ...systemLabelStyle(selected, 'owned'),
      marker: 'station',
    })
    name.position.set(x + radius + 1.5, y - radius)
    labels.addChild(name)
    hit(name, id, options, 1)
    if (selected) {
      bodies.addChild(
        new ChartSelectionOutline('fixed', (outline, offset) =>
          outline.circle(x, y, radius + offset),
        ),
      )
    }
  }
}
