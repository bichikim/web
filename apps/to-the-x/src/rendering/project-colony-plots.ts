import {type Mesh3D, Vector3, type View3D} from '@pixi/3d'
import type {PointData} from 'pixi.js'
import type {GlobeDirection} from './colony-grid'
import type {ColonyPlot} from './colony-plots'

const MARKER_MARGIN = 8
const MINIMUM_CORNERS = 3

export interface ProjectedFacility {
  readonly border: string
  readonly path: string
  readonly marker?: PointData
}

export interface ProjectedColonyPlots {
  readonly facilities: ReadonlyMap<string, ProjectedFacility>
  readonly vacant: string
  readonly vacantBorder: string
}

interface CameraPoint {
  readonly world: Vector3
  readonly facing: number
  readonly screen: PointData | null
}

const coordinates = ({x, y}: PointData) => `${x.toFixed(2)} ${y.toFixed(2)}`

const facilityAnchors = (plots: readonly ColonyPlot[]) => {
  const groups = new Map<string, GlobeDirection[]>()
  for (const {building, cell} of plots) {
    if (building !== undefined) {
      const group = groups.get(building)
      if (group === undefined) {
        groups.set(building, [cell.center])
      } else {
        group.push(cell.center)
      }
    }
  }
  return new Map(
    [...groups].map(([id, points]) => {
      const center = points.reduce<Vector3>((sum, point) => sum.add(point), new Vector3())
      const anchor = points.reduce((closest, point) =>
        center.dot(point) > center.dot(closest) ? point : closest,
      )
      return [id, anchor] as const
    }),
  )
}

const createGlobeProjection = (view: View3D, globe: Mesh3D) => {
  const transform = globe.getGlobalTransform()
  const camera = view.camera.position
  const cache = new Map<GlobeDirection, CameraPoint>()
  const project = (world: Vector3) => view.worldToScreen(world, undefined, true)
  const get = (direction: GlobeDirection): CameraPoint => {
    const existing = cache.get(direction)
    if (existing !== undefined) {
      return existing
    }
    const world = new Vector3().copyFrom(direction).applyAffineMatrix4(transform)
    const facing = world.dot(camera)
    const point = {facing, screen: facing >= 0 ? project(world) : null, world}
    cache.set(direction, point)
    return point
  }
  const horizon = (first: CameraPoint, second: CameraPoint) =>
    first.facing * second.facing < 0
      ? project(
          new Vector3()
            .copyFrom(second.world)
            .subtract(first.world)
            .multiplyScalar(first.facing / (first.facing - second.facing))
            .add(first.world)
            .normalize(),
        )
      : null
  return {get, horizon}
}

const projectCell = (
  plot: ColonyPlot,
  projection: ReturnType<typeof createGlobeProjection>,
  plots: readonly ColonyPlot[],
) => {
  const {cell, district} = plot
  const points = cell.corners.map(projection.get)
  const visible: PointData[] = []
  const boundary: string[] = []
  for (const [index, point] of points.entries()) {
    const nextIndex = (index + 1) % points.length
    const next = points[nextIndex]
    const crossing = projection.horizon(point, next)
    if (point.screen !== null) {
      visible.push(point.screen)
    }
    if (crossing !== null) {
      visible.push(crossing)
    }
    const start = point.screen ?? crossing
    const end = next.screen ?? crossing
    if (district !== undefined && start !== null && end !== null) {
      const inside = cell.neighbors.some((id) => {
        const adjacent = plots[id]
        return (
          adjacent.district === district &&
          adjacent.cell.corners.includes(cell.corners[index]) &&
          adjacent.cell.corners.includes(cell.corners[nextIndex])
        )
      })
      if (!inside) {
        boundary.push(`M${coordinates(start)}L${coordinates(end)}`)
      }
    }
  }
  return {boundary: boundary.join(''), visible}
}

const projectColonyPlots = (
  view: View3D,
  globe: Mesh3D,
  plots: readonly ColonyPlot[],
  anchors: ReadonlyMap<string, GlobeDirection>,
): ProjectedColonyPlots => {
  const projection = createGlobeProjection(view, globe)
  const facilities = new Map<string, ProjectedFacility>()
  const vacant: string[] = []
  const vacantBorder: string[] = []
  const markerLimit = view.width / (2 * view.camera.orthographicSize) - MARKER_MARGIN
  for (const plot of plots.filter(({district}) => district !== undefined)) {
    const {boundary, visible} = projectCell(plot, projection, plots)
    if (visible.length >= MINIMUM_CORNERS) {
      const path = `M${visible.map(coordinates).join('L')}Z`
      if (plot.building === undefined) {
        vacant.push(path)
        vacantBorder.push(boundary)
      } else {
        const prior = facilities.get(plot.building)
        const anchor = anchors.get(plot.building)
        const point = anchor === undefined ? null : projection.get(anchor).screen
        const marker =
          point !== null &&
          Math.hypot(point.x - view.width / 2, point.y - view.height / 2) <= markerLimit
            ? point
            : undefined
        facilities.set(plot.building, {
          border: `${prior?.border ?? ''}${boundary}`,
          marker,
          path: `${prior?.path ?? ''}${path}`,
        })
      }
    }
  }
  return {
    facilities,
    vacant: vacant.join(''),
    vacantBorder: vacantBorder.join(''),
  }
}

/** Clips regions at the horizon and projects each facility's fixed surface anchor. */
export const createColonyPlotProjection = (
  view: View3D,
  globe: Mesh3D,
  plots: readonly ColonyPlot[],
) => {
  const anchors = facilityAnchors(plots)
  return {
    anchor: (facility: string) => anchors.get(facility),
    project: () => projectColonyPlots(view, globe, plots, anchors),
  }
}
