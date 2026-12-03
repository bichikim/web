import {createBeltGame} from '../../game/__tests__/fixtures/asteroids'
import {createSettlement} from '../../game/__tests__/fixtures/settlement'
import {createReadyGame} from '../../game/__tests__/fixtures/departure'
import {mothershipId} from '../../game/mothership-fleet'
import {stationId} from '../../game/orbital-station'
import {themeColorNumber} from '../../theme/theme'
import 'pixi.js/events'
import {deployedGame} from '../../game/__tests__/fixtures/crafts'
import {Bounds, Container, EventBoundary, FederatedPointerEvent, Graphics, Text} from 'pixi.js'
import {beforeEach, describe, expect, it, vi} from 'vitest'
import {drawChart, updateChartScreenScale} from '../chart'
import {createGame} from '../../game/create'
import {copyGame} from '../../game/state'
import {layoutPlanets, SYSTEM_CENTER} from '../../game/generation/layout'
import {layoutSystemPlanets} from '../../game/generation/system-layout'
import {SYSTEM_DISPLAY} from '../system-layout'
import {systemPlanets} from '../system-planets'
import {focusedCamera} from '../navigation-camera'
import {mockGradientTextures} from './fixtures/gradients'

beforeEach(() => {
  mockGradientTextures()
  // No GPU renderer runs here; derive hit-test matrices from the current scene transforms.
  vi.spyOn(Container.prototype, 'worldTransform', 'get').mockImplementation(
    function worldTransform(this: Container) {
      return this.getGlobalTransform()
    },
  )
  vi.spyOn(Text.prototype, 'bounds', 'get').mockImplementation(function bounds(this: Text) {
    const result = new Bounds()
    result.addFrame(-60 * this.anchor.x, 0, 60 * (1 - this.anchor.x), 14)
    return result
  })
  vi.spyOn(Text.prototype, 'width', 'get').mockReturnValue(60)
  vi.spyOn(Text.prototype, 'height', 'get').mockReturnValue(14)
})

describe('chart input clipping', () => {
  it('should clear hover outside the visible map even when a panned planet occupies that position', () => {
    const state = createGame({cause: 'flare', seed: 731})
    const onHover = vi.fn()
    const chart = drawChart(
      {onHover, onSelect: vi.fn(), selection: state.origin.planet, state, view: 'system'},
      {destroy: vi.fn(), scene: new Container(), updateScale: vi.fn()},
    )
    const focused = focusedCamera(state.origin.system, state)
    const view = {...focused, x: focused.x + 250}
    chart.updateViewport({fit: 1, height: 420, view, width: 700})
    const outer = layoutPlanets(
      systemPlanets(state, state.origin.system, state.origin.planet),
      SYSTEM_DISPLAY,
    ).reduce((right, planet) => (planet.x > right.x ? planet : right))
    const hidden = {
      x: SYSTEM_CENTER.x + 250 + (outer.x - SYSTEM_CENTER.x) * 1.25,
      y: SYSTEM_CENTER.y + (outer.y - SYSTEM_CENTER.y) * 1.25,
    }
    const boundary = new EventBoundary(chart.scene)
    const event = new FederatedPointerEvent(boundary)
    event.type = 'pointermove'
    event.pointerType = 'mouse'
    event.pointerId = 1
    const primary = chart.scene.getChildByLabel(`star:${state.origin.system}`, true)!
    const bounds = primary.getBounds()
    event.global.set(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2)
    boundary.mapEvent(event)
    expect(onHover).toHaveBeenLastCalledWith(`star:${state.origin.system}`)
    expect(hidden.x).toBeGreaterThan(700)
    event.global.set(hidden.x, hidden.y)
    boundary.mapEvent(event)
    expect(onHover).toHaveBeenLastCalledWith(null)
    expect(boundary.hitTest(hidden.x, hidden.y)).toBeNull()
    chart.scene.destroy({children: true})
  })
})

describe('system painting', () => {
  it('should leave a lit margin beyond the outer orbit so its shadow can fade into the backdrop', () => {
    const state = createGame({cause: 'flare', seed: 731, startSystem: 'single'})
    const system = state.origin.system
    const chart = drawChart(
      {onSelect: vi.fn(), selection: state.origin.planet, state, view: 'system'},
      {destroy: vi.fn(), scene: new Container(), updateScale: vi.fn()},
    )
    const outerEdge = Math.max(
      ...layoutSystemPlanets(state, system, SYSTEM_DISPLAY).map(
        ({center, distance, radius}) =>
          Math.hypot(center.x - SYSTEM_CENTER.x, center.y - SYSTEM_CENTER.y) + distance + radius,
      ),
    )
    const backdrop = chart.scene.getChildByLabel('space-backdrop', true)!
    expect(backdrop.getLocalBounds().width / 2).toBeGreaterThan(outerEdge * 1.5)
    chart.scene.destroy({children: true})
  })

  it('should cast inner bodies’ shadows over outer bodies while keeping each body above its own shadow', () => {
    const state = createGame({cause: 'flare', seed: 731})
    const chart = drawChart(
      {onSelect: vi.fn(), selection: state.origin.planet, state, view: 'system'},
      {destroy: vi.fn(), scene: new Container(), updateScale: vi.fn()},
    )
    const world = chart.scene.getChildByLabel('system-world', true)!
    const visible = new Set(
      systemPlanets(state, state.origin.system, state.origin.planet).map(({id}) => id),
    )
    const planets = layoutSystemPlanets(state, state.origin.system, SYSTEM_DISPLAY).filter(
      ({planet}) =>
        visible.has(planet.id) && planet.belt === undefined && planet.satellite === undefined,
    )
    const inner = planets[0].planet.id
    const outer = planets.at(-1)!.planet.id
    const paintOrder = world.children.map(({label}) => label)
    const shadowOrder = paintOrder.filter((label) =>
      [outer, inner, `shadow:${outer}`, `shadow:${inner}`, `star:${state.origin.system}`].includes(
        label,
      ),
    )
    expect(shadowOrder).toEqual([
      `shadow:${outer}`,
      outer,
      `shadow:${inner}`,
      inner,
      `star:${state.origin.system}`,
    ])
    expect(world.getChildByLabel(`shadow:${inner}`)?.eventMode).toBe('none')
    chart.scene.destroy({children: true})
  })

  it('should select and hover a debris annulus without intercepting the star or overlying planets', () => {
    const state = createBeltGame()
    const belt = state.planets.find((planet) => planet.belt !== undefined)!
    const onSelect = vi.fn()
    const onHover = vi.fn()
    const chart = drawChart(
      {onHover, onSelect, selection: belt.id, state, view: 'system'},
      {destroy: vi.fn(), scene: new Container(), updateScale: vi.fn()},
    )
    const marker = chart.scene.getChildByLabel(`asteroid-belt:${belt.id}`, true) as Graphics
    const position = layoutPlanets(systemPlanets(state, belt.system, belt.id), SYSTEM_DISPLAY).find(
      ({planet}) => planet.id === belt.id,
    )!
    expect(marker.hitArea!.contains(SYSTEM_CENTER.x, SYSTEM_CENTER.y)).toBe(false)
    expect(marker.hitArea!.contains(position.x, position.y)).toBe(true)
    const event = new FederatedPointerEvent(new EventBoundary(chart.scene))
    marker.emit('pointerover', event)
    expect(onHover).toHaveBeenLastCalledWith(belt.id)
    marker.emit('pointertap', event)
    expect(onSelect).toHaveBeenLastCalledWith(belt.id)
    const caption = chart.scene
      .getChildrenByLabel('chart-label', true)
      .find((item) =>
        item.children.some((child) => child instanceof Text && child.text === belt.name),
      )!
    caption.emit('pointertap', event)
    expect(onSelect).toHaveBeenLastCalledWith(belt.id)
    const world = chart.scene.getChildByLabel('system-world', true)!
    expect(world.children.indexOf(marker)).toBeLessThan(
      world.children.findIndex(
        (child) =>
          child !== marker &&
          child.eventMode === 'static' &&
          !child.label.startsWith('asteroid-belt:'),
      ),
    )
    chart.scene.destroy({children: true})
  })
  it.each(['single', 'circumprimary', 'circumbinary'] as const)(
    'should paint only visible orbits behind all opaque celestial bodies (%s)',
    (kind) => {
      const pair = kind === 'circumbinary'
      const state = copyGame(createGame({cause: 'flare', seed: 731}))
      if (kind !== 'single') {
        const star = state.stars[0]
        star.companions = [
          {
            age: star.age,
            eccentricity: 0.2,
            id: `star:${star.system}:1`,
            lifetime: star.lifetime,
            luminosity: 0.1,
            mass: star.mass * 0.5,
            name: '동반성',
            orbit: pair ? 0.1 : 1000,
            spectral: 'M',
            temperature: 3000,
          },
        ]
        if (pair) {
          state.planets[0].formation!.hostMass = star.mass * 1.5
        }
      }
      const chart = drawChart(
        {onSelect: vi.fn(), selection: state.origin.planet, state, view: 'system'},
        {destroy: vi.fn(), scene: new Container(), updateScale: vi.fn()},
      )
      const world = chart.scene.getChildByLabel('system-world', true)!
      const painted: Graphics[] = []
      const collect = (parent: Container) => {
        for (const child of parent.children) {
          if (child instanceof Graphics) {
            painted.push(child)
          }
          collect(child)
        }
      }
      collect(world)
      const orbits = world.getChildByLabel('system-orbits')!.children as Graphics[]
      const bodies = painted.filter(
        (graphic) => graphic.eventMode === 'static' && !graphic.label.startsWith('asteroid-belt:'),
      )
      const planets = state.planets.filter((planet) => planet.belt === undefined)
      expect(orbits).toHaveLength(planets.length + 1)
      for (const orbit of orbits) {
        expect(orbit.context.instructions).toContainEqual(
          expect.objectContaining({
            action: 'stroke',
            data: expect.objectContaining({style: expect.objectContaining({pixelLine: true})}),
          }),
        )
      }
      expect(bodies).toHaveLength(planets.length + 2 + (state.stars[0].companions?.length ?? 0))
      expect(Math.max(...orbits.map((graphic) => painted.indexOf(graphic)))).toBeLessThan(
        Math.min(...bodies.map((graphic) => painted.indexOf(graphic))),
      )
      if (pair) {
        const labels = chart.scene.getChildByLabel('system-labels', true)!.children
        const names = labels.filter((label) =>
          label.children.some((item) => item instanceof Text && item.text.includes('형')),
        )
        expect(names).toHaveLength(2)
        expect(names[0].y).toBeLessThan(SYSTEM_CENTER.y)
        expect(names[1].y).toBeGreaterThan(SYSTEM_CENTER.y)
        expect(names[0].pivot.y).toBeGreaterThan(0)
      }
      bodies[1].emit('pointerover', new FederatedPointerEvent(new EventBoundary(chart.scene)))
      expect(bodies[1].alpha).toBe(1)
      chart.scene.destroy({children: true})
    },
  )
})

describe('chart labels', () => {
  it.each([
    ['colony', 'fill', '식민지', true, 'amber'],
    ['outpost', 'stroke', '준식민지', false, 'signal'],
    ['unsettled', undefined, undefined, true, 'paper'],
    ['unsettled', undefined, undefined, false, 'muted'],
  ] as const)(
    'should show %s and selection on its nameplate',
    (status, paint, kind, selected, color) => {
      const state = copyGame(createSettlement(200))
      const base = state.planets.find(({id}) => id === 'talassa')!
      base.colony = status !== 'unsettled'
      base.habitat = status === 'outpost' ? 0.89 : 0.9
      const name = kind === undefined ? base.name : `${base.name} · ${kind}`
      const chart = drawChart(
        {onSelect: vi.fn(), selection: selected ? base.id : '', state, view: 'system'},
        {destroy: vi.fn(), scene: new Container(), updateScale: vi.fn()},
      )
      const nameplate = chart.scene
        .getChildByLabel('system-labels', true)!
        .children.find((item) =>
          item.children.some((child) => child instanceof Text && child.text === name),
        )!
      expect(nameplate).toBeDefined()
      const caption = nameplate.children.find((child) => child instanceof Text)!
      const fontSize = selected ? 12 : 10
      expect(caption.style.fontSize).toBe(fontSize)
      expect(caption.style.fill).toBe(themeColorNumber(color))
      const dot = nameplate.getChildByLabel('chart-label-marker') as Graphics | null
      expect(dot?.context.instructions.map(({action}) => action)).toEqual(
        paint === undefined ? undefined : [paint],
      )
      if (dot !== null) {
        const {extent, x: centerX} = chart.landmark!(base.id)!
        const radius = extent / 2
        const {x, y} = dot.getLocalBounds()
        expect(nameplate.hitArea?.contains(dot.x + x, dot.y + y)).toBe(true)
        for (const scale of [1, 4]) {
          updateChartScreenScale(chart.scene, scale)
          const caption = nameplate.getBounds()
          const gap = Math.max(
            centerX - radius - caption.x - caption.width,
            caption.x - centerX - radius,
          )
          expect(dot.getBounds().width * scale).toBeCloseTo(fontSize * 0.8)
          expect(gap * scale).toBeCloseTo(9)
        }
      }
      chart.scene.destroy({children: true})
    },
  )

  it.each([
    ['mothership', true],
    ['mothership', false],
    ['station', true],
    ['station', false],
  ] as const)(
    'should include a selectable icon and show selection in the %s nameplate (%s)',
    (kind, selected) => {
      const state = {...createReadyGame({cause: 'flare', seed: 731}), shipName: '모함 자우티'}
      const home = state.planets[0]
      const target =
        kind === 'station'
          ? {id: stationId(home.id), name: `${home.name} · 우주정거장`}
          : {id: mothershipId(state), name: '자우티 · 모함'}
      const onSelect = vi.fn()
      const chart = drawChart(
        {onSelect, selection: selected ? target.id : '', state, view: 'system'},
        {destroy: vi.fn(), scene: new Container(), updateScale: vi.fn()},
      )
      const nameplate = chart.scene
        .getChildByLabel('system-labels', true)!
        .children.find((item) =>
          item.children.some((child) => child instanceof Text && child.text === target.name),
        )!
      expect(nameplate).toBeDefined()
      const caption = nameplate.children.find((child) => child instanceof Text)!
      expect(caption.style.fontSize).toBe(selected ? 12 : 10)
      expect(caption.style.fill).toBe(themeColorNumber(selected ? 'amber' : 'signal'))
      const icon = nameplate.getChildByLabel('chart-label-marker') as Graphics
      const bounds = icon.getLocalBounds()
      expect(bounds.width).toBeGreaterThan(7)
      expect(nameplate.hitArea?.contains(icon.x + bounds.x, icon.y + bounds.y)).toBe(true)
      nameplate.emit('pointertap', new FederatedPointerEvent(new EventBoundary(chart.scene)))
      expect(onSelect).toHaveBeenLastCalledWith(target.id)
      chart.scene.destroy({children: true})
    },
  )

  it('should select a planet through its name at different zoom levels and clip hidden names', () => {
    const state = createGame({cause: 'flare', seed: 731})
    const position = layoutPlanets(
      systemPlanets(state, state.origin.system, state.origin.planet),
      SYSTEM_DISPLAY,
    ).filter(({planet}) => planet.belt === undefined && planet.satellite === undefined)[0]
    const onSelect = vi.fn()
    const onHover = vi.fn()
    const chart = drawChart(
      {onHover, onSelect, selection: state.origin.planet, state, view: 'system'},
      {destroy: vi.fn(), scene: new Container(), updateScale: vi.fn()},
    )
    const name = chart.scene
      .getChildByLabel('system-labels', true)!
      .children.find((item) =>
        item.children.some((child) => child instanceof Text && child.text === position.planet.name),
      )!
    const focused = focusedCamera(state.origin.system, state)
    const boundary = new EventBoundary(chart.scene)
    for (const scale of [1, 4]) {
      const view = {
        scale: focused.scale * scale,
        x: focused.x * scale + (SYSTEM_CENTER.x - position.x) * 1.25 * scale,
        y: focused.y * scale + (SYSTEM_CENTER.y - position.y) * 1.25 * scale,
      }
      chart.updateViewport({fit: 1, height: 420, view, width: 700})
      const bounds = name.getBounds()
      const x = bounds.x + bounds.width / 2
      const y = bounds.y + bounds.height / 2
      const target = boundary.hitTest(x, y)
      expect(target === name).toBe(true)
      const event = new FederatedPointerEvent(boundary)
      target!.emit('pointerover', event)
      expect(onHover).toHaveBeenLastCalledWith(position.planet.id)
      target!.emit('pointertap', event)
      expect(onSelect).toHaveBeenLastCalledWith(position.planet.id)
      chart.updateViewport({fit: 1, height: 420, view: {...view, x: view.x + 1000}, width: 700})
      const hidden = name.getBounds()
      expect(boundary.hitTest(hidden.x + hidden.width / 2, hidden.y + hidden.height / 2)).toBeNull()
    }
    chart.scene.destroy({children: true})
  })

  it('should preserve screen text size at every zoom, including nested miniature systems', () => {
    const scene = new Container()
    const local = new Container()
    local.scale.set(1 / 16)
    scene.addChild(local)
    const name = new Text({style: {fontSize: 12}, text: '아르카 프라임'})
    const distance = new Text({style: {fontSize: 10}, text: '1.00 AU'})
    scene.addChild(name)
    local.addChild(distance)
    for (const scale of [0.5, 1, 4, 20, 160]) {
      updateChartScreenScale(scene, scale)
      expect(name.scale.x * scale).toBeCloseTo(1)
      expect(distance.scale.x * local.scale.x * scale).toBeCloseTo(1)
      expect(name.style.fontSize).toBe(12)
      expect(distance.style.fontSize).toBe(10)
    }
    scene.destroy({children: true})
  })
})

describe('deployed ship markers', () => {
  it('should pick the mothership hull over a nearby planet’s click margin and omit empty space', () => {
    const initial = deployedGame()
    const system = initial.origin.system
    const orbit = layoutSystemPlanets(initial, system, SYSTEM_DISPLAY).find(
      ({planet, x, y}) =>
        planet.belt === undefined &&
        planet.satellite === undefined &&
        Math.cos(Math.atan2(y - SYSTEM_CENTER.y, x - SYSTEM_CENTER.x) - 2.4) > 0.7,
    )!
    const state = {...initial, location: {kind: 'orbit' as const, planet: orbit.planet.id, system}}
    const chart = drawChart(
      {onSelect: vi.fn(), selection: '', state, view: 'system'},
      {destroy: vi.fn(), scene: new Container(), updateScale: vi.fn()},
    )
    const world = chart.scene.getChildByLabel('system-world', true)!
    const hull = world.getChildByLabel(`mothership:${state.shipId}`) as Graphics
    const bounds = hull.getLocalBounds()
    const boundary = new EventBoundary(world)
    const drive = hull.toGlobal({x: -9, y: 0})
    const empty = hull.toGlobal({x: bounds.minX + 1, y: bounds.minY + 1})

    expect(boundary.hitTest(drive.x, drive.y)?.label).toBe(hull.label)
    expect(boundary.hitTest(empty.x, empty.y)?.label).not.toBe(hull.label)
    chart.scene.destroy({children: true})
  })

  it('should leave a fixed screen-space gap around a selected mothership as it zooms', () => {
    const initial = createGame({cause: 'flare', seed: 731})
    const state = {...initial, mothership: {kind: 'ready' as const}, sections: 3}
    const chart = drawChart(
      {onSelect: vi.fn(), selection: state.shipId ?? 'mothership', state, view: 'system'},
      {destroy: vi.fn(), scene: new Container(), updateScale: vi.fn()},
    )
    const hull = chart.scene.getChildByLabel(`mothership:${state.shipId}`, true) as Graphics
    const outline = chart.scene.getChildByLabel('selection-outline', true) as Graphics
    expect(outline).not.toBeNull()
    expect(outline.eventMode).toBe('none')
    expect(outline.position).toMatchObject({x: hull.x, y: hull.y})
    expect(outline.rotation).toBe(hull.rotation)
    for (const scale of [0.5, 1, 8, 32]) {
      updateChartScreenScale(chart.scene, scale)
      const gap = (outline.getLocalBounds().width - hull.getLocalBounds().width) / 2
      expect(gap * hull.scale.x * scale).toBeCloseTo(10.5)
    }
    chart.scene.destroy({children: true})
  })

  it.each([1, 28])(
    'should place the %i-section ship on a close orbit through its centre',
    (sections) => {
      const initial = createGame({cause: 'flare', seed: 731})
      const state = {...initial, mothership: {kind: 'ready' as const}, sections}
      const selection = state.origin.planet
      const chart = drawChart(
        {onSelect: vi.fn(), selection, state, view: 'system'},
        {destroy: vi.fn(), scene: new Container(), updateScale: vi.fn()},
      )
      const hull = chart.scene.getChildByLabel(`mothership:${state.shipId}`, true) as Graphics
      const bounds = hull.getLocalBounds()
      const orbit = chart.scene.getChildByLabel(
        `mothership-orbit:${state.shipId}`,
        true,
      ) as Graphics
      expect(orbit.parent?.label).toBe('system-orbits')
      const visible = new Set(
        systemPlanets(state, state.origin.system, selection).map(({id}) => id),
      )
      const planets = layoutSystemPlanets(state, state.origin.system, SYSTEM_DISPLAY).filter(
        ({planet}) => planet.belt === undefined && visible.has(planet.id),
      )
      expect(planets.some(({planet}) => planet.id === selection)).toBe(true)
      for (const planet of planets) {
        const center = hull.toLocal(planet)
        const dx = Math.max(bounds.minX - center.x, center.x - bounds.maxX, 0)
        const dy = Math.max(bounds.minY - center.y, center.y - bounds.maxY, 0)
        const distance = Math.hypot(dx, dy) * hull.scale.x - planet.radius
        if (planet.planet.id === selection) {
          expect(distance).toBeCloseTo(6)
          const midpoint = hull.toGlobal({
            x: bounds.x + bounds.width / 2,
            y: bounds.y + bounds.height / 2,
          })
          const track = orbit.getLocalBounds()
          expect(track.x + track.width / 2).toBeCloseTo(planet.x)
          expect(track.y + track.height / 2).toBeCloseTo(planet.y)
          expect(track.width / 2 - 0.5).toBeCloseTo(
            Math.hypot(midpoint.x - planet.x, midpoint.y - planet.y),
          )
        } else {
          expect(distance, planet.planet.id).toBeGreaterThanOrEqual(6)
        }
      }
      chart.scene.destroy({children: true})
    },
  )

  it('should add selectable sections forward of the same mothership stern', () => {
    const initial = createGame({cause: 'flare', seed: 731})
    const state = {...initial, mothership: {kind: 'ready' as const}, sections: 1}
    const onSelect = vi.fn()
    const charts = [1, 4].map((sections) =>
      drawChart(
        {onSelect, selection: '', state: {...state, sections}, view: 'system'},
        {destroy: vi.fn(), scene: new Container(), updateScale: vi.fn()},
      ),
    )
    const label = `mothership:${state.shipId}`
    const [base, extended] = charts.map(
      (chart) => chart.scene.getChildByLabel(label, true) as Graphics,
    )
    const initialHull = base.getLocalBounds()
    const initialSize = Math.max(initialHull.width, initialHull.height) * base.scale.x
    expect(initialSize).toBeGreaterThan(3)
    expect(initialSize).toBeLessThan(5)
    const hull = extended.getLocalBounds()
    expect(hull.minX).toBe(initialHull.minX)
    expect(hull.width).toBeGreaterThan(initialHull.width * 2)
    expect(extended.containsPoint({x: hull.maxX - 1, y: 0})).toBe(true)
    extended.emit('pointertap', new FederatedPointerEvent(new EventBoundary(charts[1].scene)))
    expect(onSelect).toHaveBeenCalledWith(state.shipId)
    charts.forEach((chart) => chart.scene.destroy({children: true}))
  })
  it('should paint a named selectable ship with the same hover and click contract as planets', () => {
    const state = deployedGame()
    const onSelect = vi.fn()
    const onHover = vi.fn()
    const chart = drawChart(
      {onHover, onSelect, selection: 'scout-1', state, view: 'system'},
      {destroy: vi.fn(), scene: new Container(), updateScale: vi.fn()},
    )
    const label = chart.scene
      .getChildrenByLabel('chart-label', true)
      .find((item) => item.children.find((child) => child instanceof Text)?.text === '탐사선 01')
    expect(label).toBeDefined()
    label!.emit('pointertap', new FederatedPointerEvent(new EventBoundary(chart.scene)))
    expect(onSelect).toHaveBeenLastCalledWith('scout-1')
    const marker = chart.scene.getChildByLabel('craft:scout-1', true) as Graphics
    expect(marker.eventMode).toBe('static')
    expect(
      marker.context.instructions.some(
        ({action, data}) =>
          action === 'fill' &&
          'path' in data &&
          data.style.alpha === 1 &&
          data.path.instructions.some(({action: shape}) => shape === 'circle'),
      ),
    ).toBe(true)
    const event = new FederatedPointerEvent(new EventBoundary(chart.scene))
    marker.emit('pointerover', event)
    expect(onHover).toHaveBeenLastCalledWith('scout-1')
    marker.emit('pointertap', event)
    expect(onSelect).toHaveBeenLastCalledWith('scout-1')
    marker.emit('pointerout', event)
    expect(onHover).toHaveBeenLastCalledWith(null)
    expect(chart.scene.getChildByLabel('craft:miner-1', true)).toBeNull()
    chart.scene.destroy({children: true})
  })
})
