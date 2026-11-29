import {
  BufferUsage,
  Color,
  Container,
  Geometry,
  Buffer as GpuBuffer,
  Graphics,
  Mesh,
  Rectangle,
  Shader,
  UniformGroup,
} from 'pixi.js'
import {type OrbitPosition, SYSTEM_CENTER} from '../game/generation/layout'
import {createRandom} from '../game/generation/random'
import type {Planet} from '../game/types'
import {surfaceLight, type SurfacePoint, type SurfaceSource} from './surface-light'
import vertex from './asteroid-belt.vert?raw'
import fragment from './asteroid-belt.frag?raw'

/* eslint-disable no-magic-numbers -- Chart dimensions and fixed GPU topology. */
const SMALL_RADIUS = 0.45
const LARGE_RADIUS = 0.8
// Covers the soft edge of both bodies at close zoom.
const BODY_GAP = 0.6
const CELL_SIZE = 2 * LARGE_RADIUS + BODY_GAP
const NEIGHBOR_OFFSETS = [-1, 0, 1]
const SHADOW_DIAMETER = 2
const SHADOW_LENGTH = 4.2
const SHADOW_REACH = Math.hypot(SHADOW_LENGTH, 1)
const NO_SHADOW_ANGLE = 4
const MINIMUM_PIXEL_RADIUS = 0.6
const OVERVIEW_SPACING_PIXELS = 8
const PICK_MARGIN = 3
const INSTANCE_STRIDE = 4
const CENTER_SOURCE = [{...SYSTEM_CENTER, luminosity: 1}]

interface Asteroid extends SurfacePoint {
  readonly radius: number
}

interface BeltAppearance {
  /** Maximum half width allowed by neighboring orbits, in chart units. */
  readonly clearance?: number
  /** Belt mass in Earth masses; omission keeps the reference density. */
  readonly mass?: number
  /** Seeded stream for this belt; omission derives a repeatable pattern from its radius. */
  readonly random?: () => number
  /** Light sources in belt-local coordinates; omission lights from the centre. */
  readonly sources?: readonly SurfaceSource[]
}

export const beltClearance = (
  positions: readonly OrbitPosition[],
  planet: Planet,
  distance: number,
): number =>
  Math.min(
    distance,
    ...positions
      .filter(
        ({planet: other}) =>
          other.id !== planet.id && other.host === planet.host && other.satellite === undefined,
      )
      .map(({distance: nearby, planet: other, radius}) => {
        const gap = Math.abs(distance - nearby)
        return other.belt === undefined ? Math.max(0, gap - radius) : gap * 0.45
      }),
  )

const placeAsteroid = (cells: Map<string, Asteroid[]>, point: Asteroid): boolean => {
  const column = Math.floor(point.x / CELL_SIZE)
  const row = Math.floor(point.y / CELL_SIZE)
  const overlaps = NEIGHBOR_OFFSETS.some((offsetX) =>
    NEIGHBOR_OFFSETS.some((offsetY) =>
      cells.get(`${column + offsetX}:${row + offsetY}`)?.some((neighbor) => {
        const spacing = point.radius + neighbor.radius + BODY_GAP
        return (point.x - neighbor.x) ** 2 + (point.y - neighbor.y) ** 2 < spacing ** 2
      }),
    ),
  )
  if (overlaps) {
    return false
  }
  const key = `${column}:${row}`
  const cell = cells.get(key)
  if (cell === undefined) {
    cells.set(key, [point])
  } else {
    cell.push(point)
  }
  return true
}

const beltAsteroids = (
  distance: number,
  mass: number,
  halfWidth: number,
  random: () => number,
): Asteroid[] => {
  const abundance = Math.max(0, Math.min(1, Math.log10(Math.max(mass, 0.0003) / 0.0003) / 3.3))
  const count = Math.max(
    24,
    Math.min(2048, Math.round((2 * Math.PI * distance) / (10 - abundance * 4))),
  )
  const phase = random() * Math.PI * 2
  const points: Asteroid[] = []
  const cells = new Map<string, Asteroid[]>()
  for (let index = 0; index < count * 2 && points.length < count; index += 1) {
    const angle = phase + index * 2.399963 + (random() - 0.5) * 0.35
    const orbit = distance + (random() * 2 - 1) * halfWidth
    const point = {
      radius: points.length % 4 === 0 ? LARGE_RADIUS : SMALL_RADIUS,
      x: SYSTEM_CENTER.x + Math.cos(angle) * orbit,
      y: SYSTEM_CENTER.y + Math.sin(angle) * orbit,
    }
    if (placeAsteroid(cells, point)) {
      points.push(point)
    }
  }
  return points
}

const instanceData = (points: readonly Asteroid[], sources: readonly SurfaceSource[]) => {
  const data = new Float32Array(points.length * INSTANCE_STRIDE)
  points.forEach((asteroid, index) => {
    const {radius, x, y} = asteroid
    const light = sources.length === 0 ? null : surfaceLight(asteroid, sources)
    const heading = light === null ? NO_SHADOW_ANGLE : Math.atan2(-light.y, -light.x)
    data.set([x, y, radius, heading], index * INSTANCE_STRIDE)
  })
  return data
}

const selectionBand = (distance: number, halfWidth: number, color: number) =>
  new Graphics({eventMode: 'none'})
    .circle(SYSTEM_CENTER.x, SYSTEM_CENTER.y, distance + halfWidth)
    .fill({alpha: 0.1, color})
    .circle(SYSTEM_CENTER.x, SYSTEM_CENTER.y, distance - halfWidth)
    .cut()

const asteroidMesh = (data: Float32Array, color: number, extent: number) => {
  const buffer = new GpuBuffer({data, usage: BufferUsage.VERTEX + BufferUsage.COPY_DST})
  const geometry = new Geometry({
    attributes: {
      aAsteroid: {buffer, format: 'float32x4', instance: true},
      aPosition: {buffer: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), format: 'float32x2'},
    },
    indexBuffer: new Uint16Array([0, 1, 2, 0, 2, 3]),
    instanceCount: data.length / INSTANCE_STRIDE,
  })
  const uniforms = new UniformGroup({
    uMinimumRadius: {type: 'f32', value: 0},
    uShadowLength: {type: 'f32', value: SHADOW_LENGTH},
    uTint: {type: 'vec3<f32>', value: new Color(color).toRgbArray(new Float32Array(3))},
  })
  const shader = Shader.from({
    gl: {fragment, name: 'asteroid-belt', vertex},
    resources: {asteroidUniforms: uniforms},
  })
  const {x, y} = SYSTEM_CENTER
  const mesh = new Mesh({
    boundsArea: new Rectangle(x - extent, y - extent, extent * 2, extent * 2),
    eventMode: 'none',
    geometry,
    shader,
  })
  mesh.once('destroyed', () => {
    geometry.destroy(true)
    shader.destroy()
  })
  return {buffer, mesh, uniforms}
}

class AsteroidBelt extends Container {
  readonly halfWidth: number
  private readonly points: readonly Asteroid[]
  private readonly overview: Float32Array
  private readonly drawing: ReturnType<typeof asteroidMesh>
  private readonly sources: readonly SurfaceSource[]
  private closePoints: readonly Asteroid[] | undefined

  constructor(
    private readonly distance: number,
    selected: boolean,
    color: number,
    {
      clearance = distance,
      mass = 0.0005,
      random = createRandom(0, String(distance)),
      sources = CENTER_SOURCE,
    }: BeltAppearance,
  ) {
    super()
    this.sources = sources
    const {x, y} = SYSTEM_CENTER
    const halfWidth = Math.min(32, Math.max(12, distance * 0.045), clearance, distance)
    this.halfWidth = halfWidth
    this.points = beltAsteroids(distance, mass, halfWidth, random)
    this.overview = instanceData(this.points, [])
    this.drawing = asteroidMesh(this.overview, color, distance + halfWidth + SHADOW_LENGTH)
    if (selected) {
      this.addChild(selectionBand(distance, halfWidth, color))
    }
    this.addChild(this.drawing.mesh)
    this.hitArea = {
      contains: (pointX: number, pointY: number) =>
        Math.abs(Math.hypot(pointX - x, pointY - y) - distance) <= halfWidth + PICK_MARGIN,
    }
  }

  updateView(bounds: Rectangle, screenScale: number): void {
    const {uniforms} = this.drawing
    const minimumRadius = MINIMUM_PIXEL_RADIUS / screenScale
    if (uniforms.uniforms.uMinimumRadius !== minimumRadius) {
      uniforms.uniforms.uMinimumRadius = minimumRadius
      uniforms.update()
    }
    const close = screenScale * 2 * SMALL_RADIUS >= SHADOW_DIAMETER
    if (!close) {
      const circumference = 2 * Math.PI * this.distance * screenScale
      const count = Math.min(
        this.points.length,
        Math.max(1, Math.floor(circumference / OVERVIEW_SPACING_PIXELS)),
      )
      // Draw a prefix of the same distribution so changing zoom never relocates a dot.
      this.closePoints = undefined
      this.drawInstances(this.overview, count)
      return
    }
    const left = bounds.left - this.x
    const right = bounds.right - this.x
    const top = bounds.top - this.y
    const bottom = bounds.bottom - this.y
    const nearby = this.points.filter(({radius, x, y}) => {
      // Keep a caster just outside the view while its shadow can still enter the frame.
      const reach = radius * SHADOW_REACH
      return x + reach >= left && x - reach <= right && y + reach >= top && y - reach <= bottom
    })
    const previous = this.closePoints
    if (
      nearby.length === previous?.length &&
      nearby.every((point, index) => point === previous[index])
    ) {
      return
    }
    this.closePoints = nearby
    this.drawInstances(instanceData(nearby, this.sources))
  }

  private drawInstances(data: Float32Array, count = data.length / INSTANCE_STRIDE): void {
    const {buffer, mesh} = this.drawing
    mesh.visible = count > 0
    mesh.geometry.instanceCount = count
    if (mesh.visible && buffer.data !== data) {
      buffer.data = data
      buffer.update()
    }
  }
}

export const createAsteroidBelt = (
  distance: number,
  selected: boolean,
  color: number,
  appearance: BeltAppearance = {},
): AsteroidBelt => new AsteroidBelt(distance, selected, color, appearance)
