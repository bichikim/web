import type {StarField} from './star-field'
import {Container, Graphics, Rectangle} from 'pixi.js'
import {GALAXY_FRAME, galaxyCatalog} from '../game/generation/galaxy'
import {currentSystem} from '../game/state'
import type {SystemId, SystemMarker} from '../game/types'
import type {ChartOptions} from './chart'
import {type ChartViewport, projectPoint} from './chart-viewport'
import {drawGalaxyRoutes} from './galaxy-routes'
import {createGalaxyLabels} from './galaxy-labels'
import {drawRouteFlow} from './route-flow'
import {warpReach} from '../game/warp-reach'
import {themeColorNumber} from '../theme/theme'
const INTERACTION_THRESHOLD = 0.5
const KNOWN_SIZE = 3
const PICK_RADIUS = 16
const TOUCH_RADIUS = 24
const SELECT_RADIUS = 8
const markerPoint = (marker: SystemMarker) => ({
  x: marker.x * GALAXY_FRAME.width,
  y: marker.y * GALAXY_FRAME.height,
})
/** A shared GPU star field and sparse annotations use one indexed interaction surface. */
export const createGalaxyLayer = (options: ChartOptions, field: StarField) => {
  const scene = new Container()
  const annotations = new Container()
  const points = new Container({eventMode: 'none'})
  const routes = new Graphics({eventMode: 'none'})
  const flow = new Graphics()
  routes.addChild(flow)
  points.addChild(field.scene)
  const catalog = galaxyCatalog(options.state)
  const known = new Set(options.state.discoveries.map((entry) => entry.system))
  const selected = options.selection.replace(/^star:/u, '') as SystemId
  const departure = currentSystem(options.state)
  const markers = [...new Set([...known, options.state.origin.system])].flatMap((id) => {
    const marker = catalog.byId.get(id)
    if (marker === undefined) {
      return []
    }
    const graphic = new Graphics()
      .circle(0, 0, KNOWN_SIZE / 2)
      .fill(
        id === options.state.origin.system ? themeColorNumber('amber') : themeColorNumber('signal'),
      )
    annotations.addChild(graphic)
    return [{graphic, marker}]
  })
  const selectionColor = themeColorNumber(
    warpReach(options.state, selected).reachable ? 'signal' : 'error',
  )
  const selection = new Graphics()
    .circle(0, 0, SELECT_RADIUS)
    .stroke({color: selectionColor, width: 2})
  const marker = catalog.byId.get(selected)
  selection.visible = marker !== undefined && selected !== departure
  annotations.addChild(selection)
  const position = departure === null ? undefined : catalog.byId.get(departure)
  if (position !== undefined) {
    const graphic = new Graphics()
      .circle(0, 0, SELECT_RADIUS)
      .stroke({color: themeColorNumber('signal'), width: 2})
      .circle(0, 0, KNOWN_SIZE)
      .fill(themeColorNumber('signal'))
    markers.push({graphic, marker: position})
    annotations.addChild(graphic)
  }
  const captions = createGalaxyLabels(options)
  annotations.addChild(captions.scene)
  scene.addChild(points, routes, annotations)
  scene.eventMode = 'static'
  scene.interactiveChildren = true
  scene.cursor = 'crosshair'
  let projection: ChartViewport = {
    fit: 1,
    height: GALAXY_FRAME.height,
    view: {scale: 1, x: 0, y: 0},
    width: GALAXY_FRAME.width,
  }
  let elapsed = 0
  let flowing = false
  const pick = (event: {
    getLocalPosition: (container: Container) => {x: number; y: number}
    pointerType?: string
  }) => {
    const point = event.getLocalPosition(scene)
    const {view} = projection
    const x = GALAXY_FRAME.width / 2 + (point.x - GALAXY_FRAME.width / 2 - view.x) / view.scale
    const y = GALAXY_FRAME.height / 2 + (point.y - GALAXY_FRAME.height / 2 - view.y) / view.scale
    const radius = event.pointerType === 'touch' ? TOUCH_RADIUS : PICK_RADIUS
    return catalog.nearest(x, y, radius / (projection.fit * view.scale))
  }
  scene.on('pointertap', (event) => {
    const target = pick(event)
    if (target !== undefined) {
      options.onSelect(target.id)
    }
  })
  scene.on('pointermove', (event) => {
    const target = pick(event)
    options.onHover?.(target?.id ?? null)
  })
  scene.on('pointerout', () => {
    options.onHover?.(null)
  })
  return {
    animate: (delta: number) => {
      if (!flowing) {
        return false
      }
      elapsed += delta
      drawRouteFlow(options.state, selected, flow, {...projection, elapsed})
      return true
    },
    scene,
    updateViewport: (viewport: ChartViewport, overview: number) => {
      projection = viewport
      const {view} = viewport
      const {fit} = viewport
      points.scale.set(view.scale)
      points.position.set(
        (GALAXY_FRAME.width / 2) * (1 - view.scale) + view.x,
        (GALAXY_FRAME.height / 2) * (1 - view.scale) + view.y,
      )
      field.updateScale(fit * view.scale)
      points.alpha = overview
      points.visible = overview > 0
      drawGalaxyRoutes(options, selected, routes, viewport)
      captions.updateViewport(viewport)
      scene.hitArea = new Rectangle(
        (GALAXY_FRAME.width - viewport.width / fit) / 2,
        (GALAXY_FRAME.height - viewport.height / fit) / 2,
        viewport.width / fit,
        viewport.height / fit,
      )
      for (const {marker: target, graphic} of markers) {
        const point = projectPoint(markerPoint(target), view)
        graphic.position.set(point.x, point.y)
        graphic.scale.set(1 / fit)
      }
      if (marker !== undefined) {
        const point = projectPoint(markerPoint(marker), view)
        selection.position.set(point.x, point.y)
      }
      selection.scale.set(1 / fit)
      annotations.alpha = overview
      annotations.visible = overview > 0
      routes.alpha = overview
      routes.visible = overview > 0
      flowing =
        overview > INTERACTION_THRESHOLD &&
        drawRouteFlow(options.state, selected, flow, {...viewport, elapsed})
      scene.eventMode = overview > INTERACTION_THRESHOLD ? 'static' : 'none'
    },
  }
}
