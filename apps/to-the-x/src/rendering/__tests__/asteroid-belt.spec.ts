import {Container, Mesh, Rectangle} from 'pixi.js'
import {describe, expect, it} from 'vitest'
import {createAsteroidBelt} from '../asteroid-belt'
import {SYSTEM_CENTER} from '../../game/generation/layout'

const mesh = (belt: Container) => belt.children.find((child) => child instanceof Mesh)!
const count = (belt: Container) => mesh(belt).geometry.instanceCount

describe('createAsteroidBelt', () => {
  it('should keep comparable particle spacing with a bounded count', () => {
    const owner = new Container()
    const inner = owner.addChild(createAsteroidBelt(100, false, 0xffffff))
    const outer = owner.addChild(createAsteroidBelt(500, false, 0xffffff))
    const vast = owner.addChild(createAsteroidBelt(1000000, false, 0xffffff))
    expect(count(outer) / count(inner)).toBeCloseTo(5, 0)
    expect(count(vast)).toBe(2048)
    owner.destroy({children: true})
  })

  it.each([false, true])(
    'should keep the orbital band selectable with selection %s',
    (selected) => {
      const belt = createAsteroidBelt(100, selected, 0xffffff)
      const hit = belt.hitArea!
      expect(hit.contains(SYSTEM_CENTER.x + 100, SYSTEM_CENTER.y)).toBe(true)
      expect(hit.contains(SYSTEM_CENTER.x, SYSTEM_CENTER.y - 100)).toBe(true)
      expect(hit.contains(SYSTEM_CENTER.x, SYSTEM_CENTER.y)).toBe(false)
      expect(hit.contains(SYSTEM_CENTER.x + 120, SYSTEM_CENTER.y)).toBe(false)
      belt.destroy({children: true})
    },
  )

  it('should thin the overview as the belt shrinks on screen and restore its points on zoom in', () => {
    const belt = createAsteroidBelt(100, false, 0xffffff)
    const bounds = new Rectangle(0, 0, 700, 420)
    const overview = mesh(belt).geometry.getBuffer('aAsteroid').data

    belt.updateView(bounds, 0.25)
    expect(count(belt)).toBe(19)
    belt.updateView(bounds, 0.5)
    expect(count(belt)).toBe(39)
    belt.updateView(bounds, 1)
    expect(count(belt)).toBe(65)
    expect(mesh(belt).geometry.getBuffer('aAsteroid').data).toBe(overview)

    belt.destroy({children: true})
  })

  it('should scatter dots across a repeatable band and respect its available orbit gap', () => {
    const owner = new Container()
    const wide = owner.addChild(createAsteroidBelt(850, false, 0xffffff))
    const repeated = owner.addChild(createAsteroidBelt(850, false, 0xffffff))
    const tight = owner.addChild(createAsteroidBelt(850, false, 0xffffff, {clearance: 10}))
    const data = (belt: Container) =>
      mesh(belt).geometry.getBuffer('aAsteroid').data as Float32Array
    const deviations = (belt: Container) => {
      const points = data(belt)
      return Array.from({length: count(belt)}, (_, index) => {
        const x = points[index * 4] - SYSTEM_CENTER.x
        const y = points[index * 4 + 1] - SYSTEM_CENTER.y
        return Math.hypot(x, y) - 850
      })
    }

    expect(data(wide)).toEqual(data(repeated))
    expect(Math.min(...deviations(wide))).toBeLessThan(-20)
    expect(Math.max(...deviations(wide))).toBeGreaterThan(20)
    expect(Math.max(...deviations(tight).map(Math.abs))).toBeLessThan(10)
    owner.destroy({children: true})
  })

  it.each([2, 32])(
    'should keep visible bodies apart at close zoom with clearance %i',
    (clearance) => {
      const belt = createAsteroidBelt(260, false, 0xffffff, {clearance, mass: 1})
      belt.updateView(new Rectangle(0, -100, 700, 620), 31.4)
      const points = mesh(belt).geometry.getBuffer('aAsteroid').data as Float32Array
      let minimumGap = Infinity
      for (let first = 0; first < points.length; first += 4) {
        for (let second = first + 4; second < points.length; second += 4) {
          const distance = Math.hypot(
            points[first] - points[second],
            points[first + 1] - points[second + 1],
          )
          minimumGap = Math.min(minimumGap, distance - points[first + 2] - points[second + 2])
        }
      }
      expect(count(belt)).toBeGreaterThan(230)
      expect(minimumGap).toBeGreaterThanOrEqual(0.5)
      belt.destroy({children: true})
    },
  )

  it('should submit only nearby asteroids and their light directions in the close view', () => {
    const {x, y} = SYSTEM_CENTER
    const belt = createAsteroidBelt(100, false, 0xffffff, {
      sources: [{luminosity: 1, x: x - 1000, y}],
    })
    belt.position.set(20, -10)
    const data = () => mesh(belt).geometry.getBuffer('aAsteroid').data
    const overview = data()
    const [firstX, firstY] = overview
    // The rock itself is just outside, but its shadow can extend into the viewport.
    const edge = new Rectangle(firstX + 22, firstY - 11, 1, 2)
    belt.updateView(edge, 4)
    expect(count(belt)).toBe(1)
    expect(Array.from(data())).toEqual([
      firstX,
      firstY,
      expect.closeTo(0.8),
      expect.closeTo(Math.atan2(firstY - y, firstX - x + 1000)),
    ])

    belt.updateView(new Rectangle(x, y, 1, 1), 4)
    expect(mesh(belt).visible).toBe(false)
    belt.updateView(edge, 1)
    expect(mesh(belt).visible).toBe(true)
    expect(data()).toBe(overview)
    expect(count(belt)).toBe(65)
    belt.destroy({children: true})
  })
})
