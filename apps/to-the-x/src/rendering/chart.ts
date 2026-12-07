import {cruiseMotion, shipTravelPath} from './cruise-motion'
import {bindChartTarget as hit} from './bind-chart-target'
import {homeRuptured} from '../game/home-ruptured'
import {attachHomeRupture} from './home-rupture'
import {createSystemPlanetGlyph, createSystemPlanetLabel, drawOrbit} from './system-body'
import {systemPlanets} from './system-planets'
import {createPlanetShadows} from './planet-shadow'
import {createMothershipHull, mothershipHullPosition} from './mothership-hull'
import {createMothershipShadow} from './mothership-shadow'
import {drawDeployedCraft} from './deployed-craft'
import {surfaceLight, type SurfacePoint, type SurfaceSource} from './surface-light'
import {stellarLayout} from './stellar-layout'
import {createSpaceBackdrop} from './space-backdrop'
import {themeColorNumber} from '../theme/theme'
import {mothershipFleet} from '../game/mothership-fleet'
import {systemCrafts} from '../game/system-crafts'
import {chartArea, type ChartViewport, projectPoint} from './chart-viewport'
import {SYSTEM_DISPLAY, systemLayout} from './system-layout'
import type {StarField} from './star-field'
import {createGalaxyLayer} from './galaxy'
import {type ChartLabelOptions, createChartLabel, systemLabelStyle} from './chart-label'
import {ChartSelectionOutline} from './chart-selection-outline'
import {drawSystemStars} from './system-stars'
import {beltClearance, createAsteroidBelt} from './asteroid-belt'
import {discoveryLevel} from '../game/discovery'
import {stationId} from '../game/orbital-station'
import {drawStations, stationPosition, stationRadius} from './station-chart'
/* eslint-disable no-magic-numbers -- Fixed pixel coordinates and glyph sizes define this vector artwork. Gameplay tuning is separate. */
import {Circle, Container, Graphics, type Renderer, Text} from 'pixi.js'
import {type ChartLandmark, MAP_FRAME, systemPosition} from './navigation-camera'
import {systemName} from '../game/presentation'
import {currentSystem} from '../game/state'
import {type layoutPlanets, SYSTEM_CENTER} from '../game/generation/layout'
import {layoutSystemPlanets} from '../game/generation/system-layout'
import {createRandom} from '../game/generation/random'
import type {GameState, Planet, SystemId} from '../game/types'
import {type JourneyClock, journeyNow} from '../game/journey-time'
export type ChartView = 'galaxy' | 'system' | 'ship' | 'colony'
export interface ChartOptions {
  readonly state: GameState
  readonly clock?: JourneyClock
  /** Flat chart to display. */
  readonly view: ChartView
  /** Browsed system, independent of the fleet location. */
  readonly system?: SystemId
  /** Selected map object identifier. */
  readonly selection: string
  /** Selects the object used by the command composer. */
  readonly onSelect: (id: string) => void
  readonly homeRupture?: boolean
  /** Shows transient observation details without changing the command target. */
  readonly onHover?: (id: string | null) => void
}
interface SystemLayers {
  readonly belts: ReturnType<typeof createAsteroidBelt>[]
  readonly bodies: Container
  readonly labels: Container
  readonly orbits: Container
  readonly surfaces: SystemSurface[]
}
interface SystemSurface {
  readonly body: Graphics
  readonly distance: number
  readonly shadow: Container | null
}
interface SystemPlanetView {
  readonly positions: ReturnType<typeof layoutPlanets>
  readonly sources: readonly SurfaceSource[]
  readonly surveyed: boolean
}
const distanceFromSystemCenter = ({x, y}: SurfacePoint): number =>
  Math.hypot(x - SYSTEM_CENTER.x, y - SYSTEM_CENTER.y)

const paintSystemSurfaces = (parent: Container, surfaces: SystemSurface[]) => {
  // Painting the far side first lets each shadow land on outer bodies and pass behind its caster.
  surfaces.sort((left, right) => right.distance - left.distance)
  for (const {body, shadow} of surfaces) {
    if (shadow !== null) {
      shadow.label = `shadow:${body.label}`
      parent.addChild(shadow)
    }
    parent.addChild(body)
  }
}

const label = (parent: Container, text: string, position: SurfacePoint & ChartLabelOptions) => {
  const {x, y, color = themeColorNumber('muted'), ...style} = position
  const item = createChartLabel(text, {...style, color})
  item.position.set(x, y)
  parent.addChild(item)
  return item
}
const shipMark = (parent: Container, x: number, y: number, size = 12) => {
  const graphic = new Graphics()
    .roundRect(x - size / 2, y - size, size, size * 2, size / 2)
    .fill(themeColorNumber('ink'))
    .stroke({color: themeColorNumber('signal'), width: 2})
  graphic
    .moveTo(x - size / 2, y)
    .lineTo(x + size / 2, y)
    .stroke({color: themeColorNumber('signal'), width: 1})
  parent.addChild(graphic)
  return graphic
}
const systemPositions = (options: ChartOptions, system: SystemId) => {
  const visible = new Set(
    systemPlanets(options.state, system, options.selection).map((planet) => planet.id),
  )
  return layoutSystemPlanets(options.state, system, SYSTEM_DISPLAY).filter((position) =>
    visible.has(position.planet.id),
  )
}
const drawSystemBelts = (
  {belts, bodies: parent, labels}: SystemLayers,
  options: ChartOptions,
  positions: ReturnType<typeof layoutPlanets>,
  sources: readonly SurfaceSource[],
) => {
  for (const {planet, x, y, distance, center} of positions.filter(
    ({planet}) => planet.belt !== undefined,
  )) {
    const selected = planet.id === options.selection
    const color = themeColorNumber(selected ? 'amber' : 'muted')
    const graphic = createAsteroidBelt(distance, selected, color, {
      clearance: beltClearance(positions, planet, distance),
      mass: planet.belt?.mass,
      random: createRandom(options.state.seed, planet.id),
      sources: sources.map((source) => ({
        luminosity: source.luminosity,
        x: source.x - center.x + SYSTEM_CENTER.x,
        y: source.y - center.y + SYSTEM_CENTER.y,
      })),
    })
    graphic.position.set(center.x - SYSTEM_CENTER.x, center.y - SYSTEM_CENTER.y)
    graphic.label = `asteroid-belt:${planet.id}`
    parent.addChild(graphic)
    belts.push(graphic)
    if (selected) {
      parent.addChild(
        new ChartSelectionOutline('fixed', (outline, offset) => {
          const inner = distance - graphic.halfWidth - offset
          outline.circle(center.x, center.y, distance + graphic.halfWidth + offset)
          if (inner > 0) {
            outline.circle(center.x, center.y, inner)
          }
        }),
      )
    }
    hit(graphic, planet.id, options, 1)
    hit(
      label(labels, planet.name, {
        ...systemLabelStyle(selected),
        x: x + 8,
        y: y - 8,
      }),
      planet.id,
      options,
      1,
    )
  }
}
// The click margin sits below bodies so it only catches clicks in otherwise empty space.
const planetClickMargin = (
  planet: Planet,
  {x, y}: SurfacePoint,
  radius: number,
  options: ChartOptions,
) => {
  const margin = new Container({
    hitArea: new Circle(x, y, radius + (planet.satellite === undefined ? 14 : 7)),
    label: `planet-click-margin:${planet.id}`,
  })
  hit(margin, planet.id, options, 1)
  return margin
}
const drawSystemPlanets = (
  {bodies: parent, labels, orbits, surfaces}: SystemLayers,
  options: ChartOptions,
  {positions, sources, surveyed}: SystemPlanetView,
) => {
  const createPlanetShadow = createPlanetShadows(parent)
  const ruptured = homeRuptured(options.state) ? options.state.origin.planet : undefined
  for (const position of positions.filter(({planet}) => planet.belt === undefined)) {
    const {planet, radius, x, y, distance, center} = position
    const selected = planet.id === options.selection
    const debris = planet.id === ruptured
    drawOrbit(orbits, center, distance, planet.satellite === undefined && !debris ? 0.32 : 0.16)
    parent.addChild(planetClickMargin(planet, {x, y}, radius, options))
    const color = surveyed ? planet.color : themeColorNumber('muted')
    const light = debris ? null : surfaceLight({x, y}, sources)
    const graphic = createSystemPlanetGlyph({...planet, radius}, {color, light, x, y}, debris)
    const shadow = createPlanetShadow({x, y}, radius, light)
    surfaces.push({body: graphic, distance: distanceFromSystemCenter({x, y}), shadow})
    if (selected) {
      parent.addChild(
        new ChartSelectionOutline('fixed', (outline, offset) =>
          outline.circle(x, y, radius + offset),
        ),
      )
    }
    hit(graphic, planet.id, options, 1)
    const nameplate = createSystemPlanetLabel(position, selected, options.state.turn)
    if (nameplate !== undefined) {
      labels.addChild(nameplate)
      hit(nameplate, planet.id, options, 1)
    }
  }
}
const drawSystemContents = (
  layers: SystemLayers,
  options: ChartOptions,
  system: SystemId | null,
) => {
  const {bodies: parent, labels, orbits} = layers
  if (system === null) {
    for (let index = 0; index < 14; index += 1) {
      parent.addChild(
        new Graphics()
          .moveTo(90 + index * 38, 155)
          .lineTo(115 + index * 38, 250)
          .stroke({color: themeColorNumber('line'), width: 1}),
      )
    }
    shipMark(parent, 350, 205, 27)
    label(labels, '워프 항해 중', {
      color: themeColorNumber('paper'),
      size: 13,
      x: 200,
      y: 300,
    })
    return
  }
  const discovery = discoveryLevel(options.state, system)
  if (discovery === 0) {
    const selected = options.selection === `star:${system}`
    const unknown = new Graphics()
      .circle(SYSTEM_CENTER.x, SYSTEM_CENTER.y, 26)
      .fill({alpha: 0.01, color: themeColorNumber('ink')})
      .stroke({color: themeColorNumber('muted'), width: 1})
    parent.addChild(orbits, unknown)
    if (selected) {
      parent.addChild(
        new ChartSelectionOutline('fixed', (outline, offset) =>
          outline.circle(SYSTEM_CENTER.x, SYSTEM_CENTER.y, 26.5 + offset),
        ),
      )
    }
    hit(unknown, `star:${system}`, options)
    hit(
      label(labels, systemName(options.state, system), {
        ...systemLabelStyle(selected),
        x: SYSTEM_CENTER.x - 35,
        y: SYSTEM_CENTER.y + 33,
      }),
      `star:${system}`,
      options,
      1,
    )
    label(labels, '미분석', {x: SYSTEM_CENTER.x - 18, y: SYSTEM_CENTER.y + 55})
    return
  }
  const positions = systemPositions(options, system)
  const sources = stellarLayout(options.state, system).map((star) => ({
    luminosity: star.body.luminosity,
    x: star.x,
    y: star.y,
  }))
  if (sources.some((source) => source.luminosity > 0)) {
    parent.addChild(createSpaceBackdrop(SYSTEM_CENTER, positions))
  }
  parent.addChild(orbits)
  drawSystemBelts(layers, options, positions, sources)
  drawSystemPlanets(layers, options, {positions, sources, surveyed: discovery >= 3})
}
const shipSelectionOutline = (parent: Container, graphic: Container): ChartSelectionOutline => {
  const {x, y, width, height} = graphic.getLocalBounds()
  const border = new ChartSelectionOutline(
    'mobile',
    (outline, offset) =>
      outline.roundRect(x - offset, y - offset, width + 2 * offset, height + 2 * offset, offset),
    9,
  )
  border.position.copyFrom(graphic.position)
  border.scale.copyFrom(graphic.scale)
  border.rotation = graphic.rotation
  parent.addChild(border)
  return border
}
const drawMotherships = (
  {bodies: parent, labels, orbits, surfaces}: SystemLayers,
  options: ChartOptions,
  system: SystemId,
  renderer: Pick<Renderer, 'extract'> | undefined,
) => {
  const motions: ((now: number) => boolean)[] = []
  const positions = systemPositions(options, system)
  const sources = stellarLayout(options.state, system).map(({body, radius, x, y}) => ({
    id: body.id,
    luminosity: body.luminosity,
    radius,
    x,
    y,
  }))
  const radius = stationRadius(positions)
  const bodies = [
    ...sources,
    ...positions.filter(({planet}) => planet.belt === undefined),
    ...positions
      .filter(({planet}) => planet.orbitalStation)
      .map((host) => ({...stationPosition(host, positions, radius), radius})),
  ]
  const ships = mothershipFleet(options.state).filter(
    (ship) =>
      ship.mothership.kind !== 'unbuilt' &&
      ship.location.kind !== 'warp' &&
      ship.location.system === system,
  )
  ships.forEach((ship, index) => {
    const {location} = ship
    if (location.kind === 'warp') {
      return
    }
    const locationId = location.kind === 'orbit' ? location.planet : location.from
    const star = sources.find(({id}) => id === locationId)
    const origin =
      positions.find(({planet}) => planet.id === locationId) ??
      (star === undefined ? undefined : {...star, planet: star})
    if (origin === undefined) {
      return
    }
    const destination =
      location.kind === 'cruise'
        ? positions.find((entry) => entry.planet.id === location.target)
        : undefined
    const describeOrbit = (body: SurfacePoint & {readonly radius: number}) => ({
      body,
      phase: 2.4 + index * 2.399963,
    })
    const preferred = {x: origin.x - 38 - index * 26, y: origin.y + 35 + index * 38}
    const style = {
      bodies,
      lights: sources,
      preferred,
      ready: ship.mothership.kind === 'ready',
      sections: ship.sections,
    }
    const originOrbit = describeOrbit(star ?? origin)
    const from = mothershipHullPosition({...style, orbit: originOrbit})
    const path = shipTravelPath(
      origin,
      destination,
      location.kind === 'cruise' ? location.distance : 0,
      {
        from,
        to:
          destination === undefined
            ? from
            : mothershipHullPosition({...style, orbit: describeOrbit(destination)}),
      },
    )
    const orbit = location.kind === 'orbit' ? originOrbit : undefined
    const graphic = createMothershipHull(style, path)
    graphic.label = `mothership:${ship.shipId}`
    const light = surfaceLight(graphic.position, sources)
    const shadow =
      renderer !== undefined && light !== null
        ? createMothershipShadow(graphic, light, renderer)
        : null
    const bounds = graphic.getLocalBounds()
    graphic.updateLocalTransform()
    const center = graphic.localTransform.apply({
      x: bounds.x + bounds.width / 2,
      y: bounds.y + bounds.height / 2,
    })
    surfaces.push({body: graphic, distance: distanceFromSystemCenter(center), shadow})
    if (orbit !== undefined) {
      const radius = Math.hypot(center.x - orbit.body.x, center.y - orbit.body.y)
      drawOrbit(orbits, orbit.body, radius, 0.16).label = `mothership-orbit:${ship.shipId}`
    }
    const selected = options.selection === ship.shipId
    const selection = selected ? shipSelectionOutline(parent, graphic) : undefined
    hit(graphic, ship.shipId, options, 1)
    const name = ship.shipName.replace(/^모함\s+/u, '')
    const text = label(labels, `${name} · 모함`, {
      ...systemLabelStyle(selected, 'owned'),
      marker: 'mothership',
      x: graphic.x - 2,
      y: graphic.y + 3,
    })
    hit(text, ship.shipId, options, 1)
    const window = options.clock?.cruise[ship.shipId]
    if (window !== undefined) {
      motions.push(
        cruiseMotion(window, path.delta, path.advance(window.distance), [
          graphic,
          text,
          selection,
          shadow,
        ]),
      )
    }
  })
  return motions
}
const drawSystem = (
  scene: Container,
  options: ChartOptions,
  system: SystemId | null,
  renderer: Pick<Renderer, 'extract'> | undefined,
) => {
  const parent = new Container({label: 'system-world'})
  const labels = new Container({label: 'system-labels'})
  const orbits = new Container({eventMode: 'none', label: 'system-orbits'})
  const surfaces: SystemSurface[] = []
  const belts: SystemLayers['belts'] = []
  const layers = {belts, bodies: parent, labels, orbits, surfaces}
  labels.eventMode = 'passive'
  scene.addChild(parent, labels)
  drawSystemContents(layers, options, system)
  const motions = system === null ? [] : drawMotherships(layers, options, system, renderer)
  if (system !== null) {
    paintSystemSurfaces(parent, surfaces)
    if (discoveryLevel(options.state, system) > 0) {
      drawSystemStars({bodies: parent, labels}, options, system)
    }
    const deployed = systemCrafts(options.state, system)
    const positions = systemPositions(options, system)
    drawStations(layers, options, positions)
    for (const position of positions) {
      const crafts = deployed.filter((craft) => craft.planet === position.planet.id)
      crafts.forEach((craft, index) => {
        const x = position.x + 30
        const y = position.y - 36 - index * 28
        drawDeployedCraft(layers, options, craft, {x, y})
      })
    }
  }
  const outline = parent.children.find((child) => child instanceof ChartSelectionOutline)
  if (outline !== undefined) {
    parent.setChildIndex(outline, parent.children.length - 1)
  }
  return {belts, motions}
}
/** Updates chart details that depend on screen scale. */
export const updateChartScreenScale = (parent: Container, screenScale: number) => {
  for (const child of parent.children) {
    if (child instanceof Text || child.label === 'chart-label') {
      child.scale.set(1 / screenScale)
    } else if (child instanceof ChartSelectionOutline) {
      child.updateScale(screenScale * child.scale.x)
    } else {
      updateChartScreenScale(child, screenScale * child.scale.x)
    }
  }
}
export interface RenderedChart {
  /** Advances visible route flow by frame duration; false means no continuous rendering is needed. */
  readonly animate: (delta: number) => boolean
  readonly paintRupture?: (elapsed: number) => boolean
  readonly landmark?: (id: string) => ChartLandmark | undefined
  readonly scene: Container
  readonly updateViewport: (viewport: ChartViewport) => void
}
const mothershipLandmark = (layer: Container, id: string): ChartLandmark | undefined => {
  const body = layer.getChildByLabel(`mothership:${id}`, true)
  if (body === null) {
    return undefined
  }
  const bounds = body.getLocalBounds()
  body.updateLocalTransform()
  const {a: widthX, b: widthY, c: heightX, d: heightY} = body.localTransform
  const extent = Math.max(
    Math.abs(widthX) * bounds.width + Math.abs(heightX) * bounds.height,
    Math.abs(widthY) * bounds.width + Math.abs(heightY) * bounds.height,
  )
  if (extent <= 0) {
    return undefined
  }
  const center = body.localTransform.apply({
    x: bounds.x + bounds.width / 2,
    y: bounds.y + bounds.height / 2,
  })
  return {extent, x: center.x, y: center.y}
}
const mapLayers = (
  scene: Container,
  options: ChartOptions,
  field: StarField,
  renderer: Pick<Renderer, 'extract'> | undefined,
) => {
  const galaxy = createGalaxyLayer(options, field)
  const systems = new Container()
  const system = options.system ?? currentSystem(options.state)
  const local = new Container()
  const layout = systemLayout(options.state, system ?? options.state.origin.system)
  const {belts, motions} =
    system === null ? {belts: [], motions: []} : drawSystem(local, options, system, renderer)
  systems.addChild(local)
  const home =
    options.homeRupture && system === options.state.origin.system
      ? systemPositions(options, system).find(
          ({planet}) => planet.id === options.state.origin.planet,
        )
      : undefined
  const paintRupture = home === undefined ? undefined : attachHomeRupture(local, home)
  scene.addChild(galaxy.scene, systems)
  const updateViewport = (viewport: ChartViewport) => {
    const zoom = viewport.view.scale
    if (system !== null) {
      const position = projectPoint(systemPosition(system, options.state), viewport.view)
      const scale = layout.scale * zoom
      local.scale.set(scale)
      local.position.set(
        position.x - (MAP_FRAME.width / 2) * scale,
        position.y - (MAP_FRAME.height / 2) * scale,
      )
    }
    const progress = Math.min(1, Math.max(0, (zoom - layout.start) / (layout.end - layout.start)))
    const detail = progress * progress * (3 - 2 * progress)
    galaxy.updateViewport(viewport, 1 - detail)
    systems.alpha = detail
    systems.visible = detail > 0
    systems.eventMode = detail >= 0.5 ? 'passive' : 'none'
    if (systems.visible && belts.length > 0) {
      const scale = local.scale.x
      const bounds = chartArea(viewport, local.position, scale)
      for (const belt of belts) {
        belt.updateView(bounds, viewport.fit * scale)
      }
    }
  }
  const landmark = (id: string): ChartLandmark | undefined => {
    const positions = system === null ? [] : systemPositions(options, system)
    const station = positions.find(
      ({planet}) => planet.orbitalStation && stationId(planet.id) === id,
    )
    if (station !== undefined) {
      const radius = stationRadius(positions)
      return {extent: 2 * radius, ...stationPosition(station, positions, radius)}
    }
    const planet = positions.find((body) => body.planet.id === id && body.planet.belt === undefined)
    return planet === undefined
      ? mothershipLandmark(local, id)
      : {extent: 2 * planet.radius, x: planet.x, y: planet.y}
  }
  return {
    animate: (delta: number) => {
      const flowing = galaxy.animate(delta)
      const {clock} = options
      const now = clock === undefined ? 0 : journeyNow(clock)
      const moving = systems.visible && motions.reduce((active, move) => move(now) || active, false)
      return flowing || (moving && !clock?.paused)
    },
    landmark,
    paintRupture: (elapsed: number) => systems.visible && (paintRupture?.(elapsed) ?? false),
    updateViewport,
  }
}
export const drawChart = (
  options: ChartOptions,
  field: StarField,
  renderer?: Pick<Renderer, 'extract'>,
): RenderedChart => {
  const scene = new Container()
  const updateLayers =
    options.view === 'galaxy' || options.view === 'system'
      ? mapLayers(scene, options, field, renderer)
      : undefined
  return {
    animate: (delta) => updateLayers?.animate(delta) ?? false,
    landmark: updateLayers?.landmark,
    paintRupture: updateLayers?.paintRupture,
    scene,
    updateViewport: (viewport) => {
      scene.hitArea = chartArea(viewport)
      updateLayers?.updateViewport(viewport)
      updateChartScreenScale(scene, viewport.fit)
    },
  }
}
