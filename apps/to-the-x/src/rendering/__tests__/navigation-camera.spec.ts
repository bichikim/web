import {systemLayout} from '../system-layout'
import {describe, expect, it} from 'vitest'
import {
  chartContext,
  focusedCamera,
  MAP_FRAME,
  overviewCamera,
  systemPosition,
  targetCamera,
} from '../navigation-camera'
import {generateSystem} from '../../game/generation/universe'
import {layoutSystemPlanets} from '../../game/generation/system-layout'
import {generateStar} from '../../game/generation/star'
import {createRandom} from '../../game/generation/random'
import {stellarLayout} from '../stellar-layout'
import {SYSTEM_DISPLAY} from '../system-display'

describe('chart navigation camera', () => {
  it('should center a local target and fit its longest dimension in half the visible short edge', () => {
    const system = 's-1'
    const world = {galaxy: 'spiral' as const, seed: 731}
    const target = {extent: 24, x: 800, y: -200}
    const shortEdge = 480
    const camera = targetCamera(system, world, target, shortEdge)
    const position = systemPosition(system, world)
    const scale = systemLayout(world, system).scale * camera.scale
    expect(target.extent * scale).toBeCloseTo(shortEdge / 2)
    expect(
      camera.x +
        (position.x - MAP_FRAME.width / 2) * camera.scale +
        (target.x - MAP_FRAME.width / 2) * scale,
    ).toBeCloseTo(0)
    expect(
      camera.y +
        (position.y - MAP_FRAME.height / 2) * camera.scale +
        (target.y - MAP_FRAME.height / 2) * scale,
    ).toBeCloseTo(0)
  })

  it('should center the system and keep its outer orbits visible for an explicit reveal', () => {
    const system = 's-1'
    const generated = generateSystem(731, system)
    const world = {
      galaxy: 'spiral' as const,
      planets: generated.planets,
      seed: 731,
      stars: [generated.star],
    }
    const camera = overviewCamera(system, world)
    const center = systemPosition(system, world)
    const scale = systemLayout(world, system).scale * camera.scale
    expect((center.x - MAP_FRAME.width / 2) * camera.scale + camera.x).toBeCloseTo(0)
    expect((center.y - MAP_FRAME.height / 2) * camera.scale + camera.y).toBeCloseTo(0)
    expect(chartContext(camera, world, {x: 0, y: 0}, system).view).toBe('system')
    const bodies = layoutSystemPlanets(world, system, SYSTEM_DISPLAY)
    expect(bodies.length).toBeGreaterThan(0)
    for (const {center: host, distance, radius} of bodies) {
      const extent = Math.abs(host.y - MAP_FRAME.height / 2) + distance + radius
      expect(extent * scale).toBeLessThan(MAP_FRAME.height / 2)
    }
  })

  it('should centre the requested companion without changing the system identity', () => {
    const generated = generateSystem(731, 's-1', generateStar('s-1', createRandom(731, 's-1')))
    const world = {
      galaxy: 'spiral' as const,
      planets: generated.planets,
      seed: 731,
      stars: [generated.star],
    }
    const companion = stellarLayout(world, 's-1')[1]
    const camera = focusedCamera('s-1', world, companion.body.id)
    const position = systemPosition('s-1', world)
    const scale = systemLayout(world, 's-1').scale * camera.scale
    expect(
      (position.x - MAP_FRAME.width / 2) * camera.scale +
        camera.x +
        (companion.x - MAP_FRAME.width / 2) * scale,
    ).toBeCloseTo(0)
    expect(
      (position.y - MAP_FRAME.height / 2) * camera.scale +
        camera.y +
        (companion.y - MAP_FRAME.height / 2) * scale,
    ).toBeCloseTo(0)
    expect(chartContext(camera, world, {x: 0, y: 0}, 's-1')).toEqual({
      system: 's-1',
      view: 'system',
    })
  })
  it.each(['spiral', 'barred', 'elliptical', 'irregular'] as const)(
    'should center and select coordinates from the chosen %s morphology',
    (galaxy) => {
      const world = {galaxy, seed: 731}
      const system = 's-a'
      expect(chartContext(focusedCamera(system, world), world)).toEqual({system, view: 'system'})
    },
  )
  it('should center the chosen system while identifying it independently of the fleet location', () => {
    for (const system of ['s-0', 's-1', 's-2', 's-3'] as const) {
      const camera = focusedCamera(system)
      const position = systemPosition(system)
      expect((position.x - MAP_FRAME.width / 2) * camera.scale + camera.x).toBeCloseTo(0)
      expect((position.y - MAP_FRAME.height / 2) * camera.scale + camera.y).toBeCloseTo(0)
      expect(chartContext(camera)).toEqual({system, view: 'system'})
    }
  })

  it('should keep the star at the same world point across overview and local coordinates', () => {
    const position = systemPosition('s-1')
    const LOCAL_SCALE = systemLayout({galaxy: 'legacy', seed: 0}, 's-1').scale
    const localOrigin = {
      x: position.x - (MAP_FRAME.width / 2) * LOCAL_SCALE,
      y: position.y - (MAP_FRAME.height / 2) * LOCAL_SCALE,
    }
    for (const zoom of [1, 4, 6, 8, 20]) {
      expect((localOrigin.x + (MAP_FRAME.width / 2) * LOCAL_SCALE) * zoom).toBeCloseTo(
        position.x * zoom,
      )
      expect((localOrigin.y + (MAP_FRAME.height / 2) * LOCAL_SCALE) * zoom).toBeCloseTo(
        position.y * zoom,
      )
    }
    expect(chartContext(focusedCamera(null)).view).toBe('galaxy')
  })
  it('should follow an off-center zoom anchor when neighboring stars are densely packed', () => {
    const target = systemPosition('s-a', {galaxy: 'legacy', seed: 731})
    const point = {x: target.x - MAP_FRAME.width / 2, y: target.y - MAP_FRAME.height / 2}
    expect(chartContext(focusedCamera(null), {galaxy: 'legacy', seed: 731}, point).system).toBe(
      's-a',
    )
  })
})
